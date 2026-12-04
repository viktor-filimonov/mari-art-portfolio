"""
Wardrobe GPU Space (ZeroGPU): the generative steps.

FLUX.2-klein-base-9B with two LoRAs by fal.ai:
  /tryoff  photo of a person + garment name -> the garment alone, studio shot
           on white, as if on an invisible mannequin (fal/virtual-tryoff-lora)
  /tryon   person + top + bottom -> the person wearing them
           (fal/flux-klein-9b-virtual-tryon-lora)

Called by the wardrobe server (space/server.py) with gradio_client. The base
model is gated: accept its licence on the Hub and set HF_TOKEN as a secret.
"""

import os
import random

import gradio as gr
import spaces
import torch
from diffusers import Flux2KleinPipeline
from PIL import Image

BASE = "black-forest-labs/FLUX.2-klein-base-9B"
TOKEN = os.environ.get("HF_TOKEN")
TRYOFF_PREFIX = "TRYOFF"

pipe = Flux2KleinPipeline.from_pretrained(BASE, torch_dtype=torch.bfloat16, token=TOKEN)
pipe.load_lora_weights("fal/virtual-tryoff-lora", weight_name="virtual-tryoff-lora_diffusers.safetensors", adapter_name="tryoff")
pipe.load_lora_weights("fal/flux-klein-9b-virtual-tryon-lora", weight_name="flux-klein-tryon.safetensors", adapter_name="tryon")
pipe.to("cuda")


def fit(image: Image.Image, long_side: int = 1024) -> Image.Image:
    """RGB, long side at most `long_side`, both sides multiples of 16."""
    image = image.convert("RGB")
    k = min(1.0, long_side / max(image.size))
    w = max(256, int(image.width * k) // 16 * 16)
    h = max(256, int(image.height * k) // 16 * 16)
    return image.resize((w, h), Image.LANCZOS)


def generator(seed: int) -> torch.Generator:
    if seed is None or int(seed) < 0:
        seed = random.randint(0, 2**31 - 1)
    return torch.Generator(device="cuda").manual_seed(int(seed))


@spaces.GPU(duration=100, size="xlarge")
def tryoff(image: Image.Image, garment: str, steps: int = 28, guidance: float = 5.0, seed: int = 0) -> Image.Image:
    """Studio shot of one garment taken off the person in `image`."""
    if image is None:
        raise gr.Error("Send a photo.")
    garment = (garment or "outfit").strip()[:120]
    prompt = (
        f"{TRYOFF_PREFIX} extract the {garment} over a white background, product photography style. "
        "NO HUMAN VISIBLE (the garments maintain their 3D form like an invisible mannequin)."
    )
    pipe.set_adapters(["tryoff"], adapter_weights=[1.0])
    return pipe(
        image=fit(image),
        prompt=prompt,
        width=768,
        height=1024,
        num_inference_steps=int(steps),
        guidance_scale=float(guidance),
        generator=generator(seed),
    ).images[0]


@spaces.GPU(duration=120, size="xlarge")
def tryon(
    person: Image.Image,
    top: Image.Image,
    bottom: Image.Image | None,
    prompt: str,
    steps: int = 28,
    guidance: float = 2.5,
    seed: int = 0,
) -> Image.Image:
    """The person wearing the top and the bottom (or a dress as the top and no bottom).
    `prompt` follows the LoRA's TRYON format."""
    if person is None or top is None:
        raise gr.Error("Send a person and at least a top.")
    person = fit(person)
    images = [person, fit(top, 768)] + ([fit(bottom, 768)] if bottom is not None else [])
    pipe.set_adapters(["tryon"], adapter_weights=[1.0])
    return pipe(
        image=images,
        prompt=prompt if prompt.startswith("TRYON") else f"TRYON {prompt}",
        width=person.width,
        height=person.height,
        num_inference_steps=int(steps),
        guidance_scale=float(guidance),
        generator=generator(seed),
    ).images[0]


with gr.Blocks(title="Wardrobe GPU") as demo:
    gr.Markdown("Generative steps for the Wardrobe app. Used through the API by the wardrobe server.")
    with gr.Tab("Try-off"):
        with gr.Row():
            off_in = gr.Image(type="pil", label="Person")
            off_out = gr.Image(type="pil", label="Garment")
        off_name = gr.Textbox(value="black sweater", label="Garment")
        with gr.Row():
            off_steps = gr.Slider(8, 50, value=28, step=1, label="Steps")
            off_guidance = gr.Slider(1, 8, value=5.0, step=0.5, label="Guidance")
            off_seed = gr.Number(value=0, precision=0, label="Seed (-1 random)")
        gr.Button("Extract").click(tryoff, [off_in, off_name, off_steps, off_guidance, off_seed], off_out, api_name="tryoff")
    with gr.Tab("Try-on"):
        with gr.Row():
            on_person = gr.Image(type="pil", label="Person")
            on_top = gr.Image(type="pil", label="Top")
            on_bottom = gr.Image(type="pil", label="Bottom")
            on_out = gr.Image(type="pil", label="Result")
        on_prompt = gr.Textbox(
            value="TRYON woman with long dark hair, standing. Replace the outfit with the top and the bottom as shown in the reference images. The final image is a full body shot.",
            label="Prompt",
        )
        with gr.Row():
            on_steps = gr.Slider(8, 50, value=28, step=1, label="Steps")
            on_guidance = gr.Slider(1, 8, value=2.5, step=0.5, label="Guidance")
            on_seed = gr.Number(value=0, precision=0, label="Seed (-1 random)")
        gr.Button("Try on").click(
            tryon, [on_person, on_top, on_bottom, on_prompt, on_steps, on_guidance, on_seed], on_out, api_name="tryon"
        )

demo.queue(max_size=8).launch()
