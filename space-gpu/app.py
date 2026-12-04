"""
Wardrobe GPU Space (ZeroGPU): the generative steps.

  /tryoff  photo of a person + garment name -> that garment alone, as a clean
           studio shot on white
  /tryon   person + top + bottom (or a dress alone) -> the person wearing them

Backends, chosen with the BACKEND variable:
  qwen  (default) Qwen-Image-Edit-2511, Apache-2.0, not gated. Lightning LoRA
        for 8 steps; prithivMLmods/QIE-2511-Extract-Outfit for try-off; try-on
        through the model's own multi-image editing.
  klein FLUX.2-klein-base-9B with fal.ai's try-off and try-on LoRAs. The base
        model is gated (FLUX non-commercial licence): accept it on the Hub and
        set HF_TOKEN.

Called by the wardrobe server (space/server.py) with gradio_client.
"""

import math
import os
import random

import gradio as gr
import spaces
import torch
from PIL import Image

# The Space runtime installs its own OpenTelemetry logger provider, whose
# get_logger does not take FastAPI's arguments, so every request (Gradio's
# own startup check included) fails. This app needs none of that telemetry.
try:
    from fastapi.telemetry._asgi import NativeTelemetry

    NativeTelemetry.enabled = lambda self: False
except ImportError:
    pass

BACKEND = os.environ.get("BACKEND", "qwen").lower()
TOKEN = os.environ.get("HF_TOKEN")

if BACKEND == "klein":
    from diffusers import Flux2KleinPipeline

    pipe = Flux2KleinPipeline.from_pretrained("black-forest-labs/FLUX.2-klein-base-9B", torch_dtype=torch.bfloat16, token=TOKEN)
    pipe.load_lora_weights("fal/virtual-tryoff-lora", weight_name="virtual-tryoff-lora_diffusers.safetensors", adapter_name="tryoff")
    pipe.load_lora_weights("fal/flux-klein-9b-virtual-tryon-lora", weight_name="flux-klein-tryon.safetensors", adapter_name="tryon")
else:
    from diffusers import FlowMatchEulerDiscreteScheduler, QwenImageEditPlusPipeline

    # The scheduler the Lightning LoRA was distilled with.
    scheduler = FlowMatchEulerDiscreteScheduler.from_config(
        {
            "base_image_seq_len": 256,
            "base_shift": math.log(3),
            "invert_sigmas": False,
            "max_image_seq_len": 8192,
            "max_shift": math.log(3),
            "num_train_timesteps": 1000,
            "shift": 1.0,
            "shift_terminal": None,
            "stochastic_sampling": False,
            "time_shift_type": "exponential",
            "use_beta_sigmas": False,
            "use_dynamic_shifting": True,
            "use_exponential_sigmas": False,
            "use_karras_sigmas": False,
        }
    )
    pipe = QwenImageEditPlusPipeline.from_pretrained("Qwen/Qwen-Image-Edit-2511", scheduler=scheduler, torch_dtype=torch.bfloat16)
    pipe.load_lora_weights(
        "lightx2v/Qwen-Image-Edit-2511-Lightning",
        weight_name="Qwen-Image-Edit-2511-Lightning-8steps-V1.0-bf16.safetensors",
        adapter_name="lightning",
    )
    pipe.load_lora_weights(
        "prithivMLmods/QIE-2511-Extract-Outfit", weight_name="QIE-2511-Extract-Outfit-4200.safetensors", adapter_name="extract"
    )

pipe.to("cuda")
print(f"Loaded backend: {BACKEND}", flush=True)

# One look for everything the app draws: the figure, each piece, the figure dressed.
STYLE = (
    "a refined modern fashion illustration: crisp thin ink outlines, flat matte gouache colours "
    "with soft cel shading, subtle paper grain, minimal elegant detail, like a high-end fashion lookbook sketch"
)
STYLES = ("illustrated", "photo")

NEGATIVE = "low quality, blurry, distorted, extra limbs, text, watermark, person, mannequin head, hands"


def fit(image: Image.Image, long_side: int = 1024) -> Image.Image:
    """RGB, long side at most `long_side`, both sides multiples of 16."""
    image = image.convert("RGB")
    k = min(1.0, long_side / max(image.size))
    w = max(256, int(image.width * k) // 16 * 16)
    h = max(256, int(image.height * k) // 16 * 16)
    return image.resize((w, h), Image.LANCZOS)


def generator(seed) -> torch.Generator:
    if seed is None or int(seed) < 0:
        seed = random.randint(0, 2**31 - 1)
    return torch.Generator(device="cuda").manual_seed(int(seed))


def clean(text: str, fallback: str) -> str:
    text = "".join(ch for ch in (text or "") if ch.isalnum() or ch in " -").strip()[:60]
    return text or fallback


def edit(images: list[Image.Image], prompt: str, width: int, height: int, seed, negative: str = NEGATIVE) -> Image.Image:
    """One Qwen edit with the Lightning LoRA alone."""
    pipe.set_adapters(["lightning"], adapter_weights=[1.0])
    return pipe(
        image=images,
        prompt=prompt,
        negative_prompt=negative,
        width=width,
        height=height,
        num_inference_steps=8,
        true_cfg_scale=1.0,
        generator=generator(seed),
    ).images[0]


def illustrate_piece(shot: Image.Image, garment: str, seed) -> Image.Image:
    return edit(
        [shot],
        f"Redraw this {garment} as {STYLE}. Keep its exact shape, cut, colour, pattern and details, "
        "and the true look of its fabric: knit, cotton and wool stay matte, with no glossy highlights. "
        "The garment alone, centred, on a plain white background, no person, no text.",
        shot.width,
        shot.height,
        seed,
    )


@spaces.GPU(duration=120, size="xlarge")
def tryoff(image: Image.Image, garment: str, seed: int = 0, style: str = "photo") -> Image.Image:
    """One garment taken off the person in `image`: a studio shot, or drawn in the app's style."""
    if image is None:
        raise gr.Error("Send a photo.")
    garment = clean(garment, "outfit")
    if BACKEND == "klein":
        pipe.set_adapters(["tryoff"], adapter_weights=[1.0])
        return pipe(
            image=fit(image),
            prompt=(
                f"TRYOFF extract the {garment} over a white background, product photography style. "
                "NO HUMAN VISIBLE (the garments maintain their 3D form like an invisible mannequin)."
            ),
            width=768,
            height=1024,
            num_inference_steps=28,
            guidance_scale=5.0,
            generator=generator(seed),
        ).images[0]
    pipe.set_adapters(["lightning", "extract"], adapter_weights=[1.0, 1.0])
    shot = pipe(
        image=[fit(image)],
        prompt=(
            f"Extract the clothing and create a flat mockup. Show only the {garment}, "
            "complete and unfolded, centred on a plain white background, studio product photo."
        ),
        negative_prompt=NEGATIVE,
        width=896,
        height=1152,
        num_inference_steps=8,
        true_cfg_scale=1.0,
        generator=generator(seed),
    ).images[0]
    return illustrate_piece(shot, garment, seed) if style == "illustrated" else shot


@spaces.GPU(duration=90, size="xlarge")
def avatar(person: Image.Image, seed: int = 0) -> Image.Image:
    """The person redrawn as the app's figure: same pose and build, in plain basics, ready to dress."""
    if person is None:
        raise gr.Error("Send a photo of a person.")
    if BACKEND == "klein":
        raise gr.Error("The figure step needs the qwen backend.")
    person = fit(person)
    return edit(
        [person],
        f"Redraw the person in image 1 as {STYLE}. Keep exactly the same pose, body proportions, "
        "position and framing, full body from head to feet. Keep their hairstyle, hair colour, skin tone "
        "and face shape, with a simplified, pretty, calm face. Dress them in a plain fitted cream tank top, "
        "plain fitted cream shorts and simple nude ballet flats, nothing else, so clothes can be layered on later. "
        "Plain white background, no text.",
        person.width,
        person.height,
        seed,
        "low quality, blurry, distorted, extra limbs, extra fingers, text, watermark, photo, realistic skin texture",
    )


@spaces.GPU(duration=100, size="xlarge")
def tryon(
    person: Image.Image,
    top: Image.Image,
    bottom: Image.Image | None,
    top_name: str,
    bottom_name: str,
    seed: int = 0,
    style: str = "photo",
) -> Image.Image:
    """The person wearing the top and the bottom, or a dress (as the top) with no bottom."""
    if person is None or top is None:
        raise gr.Error("Send a person and at least a top.")
    person = fit(person)
    top_name = clean(top_name, "top")
    bottom_name = clean(bottom_name, "bottom")
    images = [person, fit(top, 768)] + ([fit(bottom, 768)] if bottom is not None else [])
    if bottom is not None:
        wear = f"the {top_name} from image 2 and the {bottom_name} from image 3"
    else:
        wear = f"the {top_name} from image 2"
    if BACKEND == "klein":
        pipe.set_adapters(["tryon"], adapter_weights=[1.0])
        return pipe(
            image=images,
            prompt=f"TRYON the person in the first image, standing. Replace the outfit with {wear} as shown in the reference images. The final image is a full body shot.",
            width=person.width,
            height=person.height,
            num_inference_steps=28,
            guidance_scale=2.5,
            generator=generator(seed),
        ).images[0]
    if style == "illustrated":
        prompt = (
            f"The illustrated figure in image 1 now wears {wear}, replacing the plain top and shorts. "
            "Copy each garment's shape, colour, pattern and details, and let it drape naturally on the body. "
            f"Keep the figure's face, hair, body, pose and framing exactly the same, and draw everything as {STYLE}. "
            "Full body, plain white background, no text."
        )
    else:
        prompt = (
            f"The person in image 1 now wears {wear}, replacing their clothes. "
            "Keep the person's face, hair, body shape, pose, shoes and accessories exactly the same. "
            "Full body, plain white background."
        )
    return edit(images, prompt, person.width, person.height, seed, "low quality, blurry, distorted, extra limbs, text, watermark")


with gr.Blocks(title="Wardrobe GPU") as demo:
    gr.Markdown(f"Generative steps for the Wardrobe app (backend: {BACKEND}). Used through the API by the wardrobe server.")
    with gr.Tab("Try-off"):
        with gr.Row():
            off_in = gr.Image(type="pil", label="Person")
            off_out = gr.Image(type="pil", label="Garment")
        off_name = gr.Textbox(value="black sweater", label="Garment")
        off_seed = gr.Number(value=0, precision=0, label="Seed (-1 random)")
        off_style = gr.Dropdown(list(STYLES), value="illustrated", label="Style")
        gr.Button("Extract").click(tryoff, [off_in, off_name, off_seed, off_style], off_out, api_name="tryoff")
    with gr.Tab("Figure"):
        with gr.Row():
            fig_in = gr.Image(type="pil", label="Person")
            fig_out = gr.Image(type="pil", label="Figure")
        fig_seed = gr.Number(value=0, precision=0, label="Seed (-1 random)")
        gr.Button("Draw").click(avatar, [fig_in, fig_seed], fig_out, api_name="avatar")
    with gr.Tab("Try-on"):
        with gr.Row():
            on_person = gr.Image(type="pil", label="Person")
            on_top = gr.Image(type="pil", label="Top or dress")
            on_bottom = gr.Image(type="pil", label="Bottom (optional)")
            on_out = gr.Image(type="pil", label="Result")
        with gr.Row():
            on_top_name = gr.Textbox(value="black sweater", label="Top")
            on_bottom_name = gr.Textbox(value="black skirt", label="Bottom")
            on_seed = gr.Number(value=0, precision=0, label="Seed (-1 random)")
            on_style = gr.Dropdown(list(STYLES), value="illustrated", label="Style")
        gr.Button("Try on").click(
            tryon, [on_person, on_top, on_bottom, on_top_name, on_bottom_name, on_seed, on_style], on_out, api_name="tryon"
        )

demo.queue(max_size=8).launch()
