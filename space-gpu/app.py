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

import contextlib
import math
import os
import random
import time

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
    # The 4-step distillation: half the steps, for the try-on the app waits on.
    pipe.load_lora_weights(
        "lightx2v/Qwen-Image-Edit-2511-Lightning",
        weight_name="Qwen-Image-Edit-2511-Lightning-4steps-V1.0-bf16.safetensors",
        adapter_name="lightning4",
    )
    pipe.load_lora_weights(
        "prithivMLmods/QIE-2511-Extract-Outfit", weight_name="QIE-2511-Extract-Outfit-4200.safetensors", adapter_name="extract"
    )
    # fal's camera LoRA (Apache-2.0): 8 views around the subject, for the turntable.
    pipe.load_lora_weights(
        "fal/Qwen-Image-Edit-2511-Multiple-Angles-LoRA",
        weight_name="qwen-image-edit-2511-multiple-angles-lora.safetensors",
        adapter_name="angles",
    )

pipe.to("cuda")
print(f"Loaded backend: {BACKEND}", flush=True)

# One look for everything the app draws: the figure, each piece, the figure dressed.
STYLE = (
    "a refined modern fashion illustration: crisp thin ink outlines, flat matte gouache colours "
    "with soft cel shading, subtle paper grain, minimal elegant detail, like a high-end fashion lookbook sketch; "
    "matte surfaces with soft, diffuse light, no glossy highlights, no wet or plastic shine"
)

# A brand that can clearly be told is kept and drawn right; an unclear mark is left out rather
# than copied garbled. The drawing model cannot judge that itself, so the model's own vision-language
# encoder (Qwen2.5-VL) is asked first, and the drawing prompt follows its answer.
BRAND_QUESTION = (
    "Look at the {garment} in this picture. Is the logo, monogram or signature pattern of a fashion brand "
    "clearly visible on it, so that you are sure which brand it is? If yes, answer with only the brand name. "
    "If there is no logo, or it is blurry, garbled, made-up looking, or you are not sure, answer NONE."
)


@torch.no_grad()
def brand_of(image: Image.Image, garment: str) -> str | None:
    """The brand clearly shown on the garment, or None."""
    if BACKEND != "qwen":
        return None
    try:
        picture = image.convert("RGB")
        picture.thumbnail((768, 768))
        text = (
            "<|im_start|>system\nYou are a helpful assistant.<|im_end|>\n<|im_start|>user\n"
            "<|vision_start|><|image_pad|><|vision_end|>"
            + BRAND_QUESTION.format(garment=garment)
            + "<|im_end|>\n<|im_start|>assistant\n"
        )
        inputs = pipe.processor(text=[text], images=[picture], return_tensors="pt").to(pipe.text_encoder.device)
        out = pipe.text_encoder.generate(**inputs, max_new_tokens=12, do_sample=False)
        answer = pipe.processor.batch_decode(out[:, inputs["input_ids"].shape[1] :], skip_special_tokens=True)[0]
    except Exception as error:
        print("brand question failed:", repr(error)[:300], flush=True)
        return None
    name = "".join(ch for ch in answer.strip().splitlines()[0] if ch.isalnum() or ch in " &-.'").strip(" .")
    print(f"brand of the {garment}: {answer.strip()!r}", flush=True)
    if not name or "none" in name.lower() or len(name) > 30:
        return None
    return name


def branding(brand: str | None) -> str:
    if brand:
        return (
            f"It is a {brand} piece. Keep its {brand} logo, monogram or pattern in the same place, size and colour as "
            f"in the picture, and draw its shape correctly, crisp and symmetrical, the way {brand} makes it, even where "
            "it looks blurry or misshapen in the picture. Add no other lettering."
        )
    return (
        "It carries no brand mark: remove every logo, emblem, monogram, letter and printed word you see on it and "
        "paint those areas in the plain colour of the surface around them, so the piece is completely plain."
    )


STYLES = ("illustrated", "photo")

NEGATIVE = "low quality, blurry, distorted, extra limbs, watermark, person, mannequin head, hands, glossy, plastic shine"


def fit(image: Image.Image, long_side: int = 1024) -> Image.Image:
    """RGB, long side `long_side` (small cutouts are scaled up), both sides multiples of 16."""
    image = image.convert("RGB")
    k = long_side / max(image.size)
    w = max(256, round(image.width * k / 16) * 16)
    h = max(256, round(image.height * k / 16) * 16)
    return image.resize((w, h), Image.LANCZOS)


def padded(image: Image.Image, ratio: float = 0.5) -> Image.Image:
    """RGB on white, widened with white to at least `ratio` (width / height), so a narrow
    cutout is never stretched by the multiple-of-16 rounding in `fit`."""
    if image.mode in ("RGBA", "LA", "P"):
        image = image.convert("RGBA")
        plate = Image.new("RGB", image.size, "white")
        plate.paste(image, mask=image.getchannel("A"))
        image = plate
    image = image.convert("RGB")
    width = max(image.width, round(image.height * ratio))
    if width == image.width:
        return image
    plate = Image.new("RGB", (width, image.height), "white")
    plate.paste(image, ((width - image.width) // 2, 0))
    return plate


def generator(seed) -> torch.Generator:
    if seed is None or int(seed) < 0:
        seed = random.randint(0, 2**31 - 1)
    return torch.Generator(device="cuda").manual_seed(int(seed))


def clean(text: str, fallback: str) -> str:
    text = "".join(ch for ch in (text or "") if ch.isalnum() or ch in " -").strip()[:60]
    return text or fallback


@contextlib.contextmanager
def reference_area(area: int | None):
    """The edit pipeline scales every reference image to about 1 MP before encoding it,
    which with a figure and three pieces costs more than the drawing itself. `area`
    (in pixels) caps that for one call."""
    if area is None or BACKEND != "qwen":
        yield
        return
    import diffusers.pipelines.qwenimage.pipeline_qwenimage_edit_plus as plus

    before = plus.VAE_IMAGE_SIZE
    plus.VAE_IMAGE_SIZE = area
    try:
        yield
    finally:
        plus.VAE_IMAGE_SIZE = before


def edit(
    images: list[Image.Image],
    prompt: str,
    width: int,
    height: int,
    seed,
    negative: str = NEGATIVE,
    steps: int = 8,
    area: int | None = None,
) -> Image.Image:
    """One Qwen edit with a Lightning LoRA alone: 8 steps, or 4 for speed."""
    pipe.set_adapters(["lightning4" if steps <= 4 else "lightning"], adapter_weights=[1.0])
    started = time.time()
    with reference_area(area):
        result = pipe(
            image=images,
            prompt=prompt,
            negative_prompt=negative,
            width=width,
            height=height,
            num_inference_steps=steps,
            true_cfg_scale=1.0,
            generator=generator(seed),
        ).images[0]
    print(f"edit: {len(images)} images, {width}x{height}, {steps} steps, {time.time() - started:.1f}s", flush=True)
    return result


def illustrate_piece(shot: Image.Image, garment: str, seed) -> Image.Image:
    return edit(
        [shot],
        f"Redraw only the {garment} as {STYLE}. Keep its exact shape, cut, colour, pattern and details, "
        "and the true look of its fabric: knit, cotton and wool stay matte with no highlights; satin and silk are smooth, "
        "with few soft folds and only a gentle sheen, never crumpled or foil-like. "
        f"{branding(brand_of(shot, garment))} The {garment} alone, centred, on a plain white background: no other clothes, shoes or bags, no person, no added text.",
        shot.width,
        shot.height,
        seed,
    )


# The drawn piece in one pass: 8 steps on a 768x1024 canvas, a few seconds on a warm GPU.
STUDIO_SIZE = (int(os.environ.get("STUDIO_W", "768")), int(os.environ.get("STUDIO_H", "1024")))
STUDIO_STEPS = int(os.environ.get("STUDIO_STEPS", "8"))


def draw_piece(image: Image.Image, garment: str, seed) -> Image.Image:
    """Lift the garment off a photo or screenshot and draw it in the app's style, in one edit."""
    width, height = STUDIO_SIZE
    brand = brand_of(image, garment)
    return edit(
        [fit(image, max(width, height))],
        f"Take only the {garment} from this picture and draw it on its own as {STYLE}: the {garment} alone, complete, "
        "front view, neatly laid out and centred on a plain white background. Keep its exact shape, cut, pattern and "
        "details, and no others, and exactly the same colour and shade as in the picture, never lighter, darker or "
        "another hue (seen past the lighting of the photo: a white piece in shade is still white). Draw every material matte, as gouache on paper: at most a thin soft "
        "highlight line, no large white reflections, nothing wet, glassy, patent or plastic-looking; even rubber, "
        "patent leather and satin get a soft satin finish, and silk has few soft folds, never crumpled or foil-like. "
        f"{branding(brand)} "
        "Leave out the person and every other item: no hair, skin or hands, no other clothes, shoes, bag or jewellery, "
        "and no text that is not on the piece itself.",
        width,
        height,
        seed,
        steps=STUDIO_STEPS,
        area=width * height,
    )


@spaces.GPU(duration=60, size="xlarge")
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
    if style == "illustrated":
        return draw_piece(image, garment, seed)
    # The Extract-Outfit LoRA lifts the whole outfit, whatever the prompt names, so a single piece is
    # taken with the plain edit and a prompt that leaves everything else out.
    shot = edit(
        [fit(image)],
        f"Take only the {garment} that the person in this photo is wearing and show it on its own as a studio "
        f"product photo: the {garment} alone, complete, front view, neatly laid out and centred on a plain white "
        "background. Leave out the person and every other item: no other clothes, no shoes, no bag, no jewellery.",
        896,
        1152,
        seed,
    )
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


# Try-on is what the app waits on, so it trades a little detail for speed: a smaller
# canvas, smaller reference latents and 4 steps.
TRYON_SIDE = int(os.environ.get("TRYON_SIDE", "896"))
TRYON_AREA = int(os.environ.get("TRYON_AREA", str(448 * 896)))
TRYON_STEPS = int(os.environ.get("TRYON_STEPS", "4"))


@spaces.GPU(duration=45, size="xlarge")
def tryon(
    person: Image.Image,
    first: Image.Image,
    second: Image.Image | None,
    third: Image.Image | None,
    first_name: str,
    second_name: str,
    third_name: str,
    seed: int = 0,
    style: str = "photo",
    keep: bool = False,
) -> Image.Image:
    """The person wearing up to three pieces: a top or dress first, then a bottom, shoes or a bag.
    With `keep`, the person is already dressed (an earlier look): the pieces are added to what
    they wear, which stays as it is."""
    if person is None or first is None:
        raise gr.Error("Send a person and at least one piece.")
    started = time.time()
    person = fit(padded(person), TRYON_SIDE if BACKEND == "qwen" else 1024)
    pieces = [(first, clean(first_name, "top"))]
    for image, name in ((second, second_name), (third, third_name)):
        if image is not None:
            pieces.append((image, clean(name, "piece")))
    images = [person] + [fit(image, min(768, TRYON_SIDE)) for image, _ in pieces]
    named = [f"the {name} from image {at + 2}" for at, (_, name) in enumerate(pieces)]
    wear = named[0] if len(named) == 1 else ", ".join(named[:-1]) + " and " + named[-1]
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
    bag = any("bag" in name for _, name in pieces)
    # Each piece comes over as it was drawn: its colour exactly, and a logo only if the drawing has one.
    faithful = (
        "Copy each piece exactly as it is drawn in its image: the same shape, cut, pattern and details, and exactly "
        "the same colour and shade, never lighter, darker or another hue (white stays white, black stays black). "
        "A logo, monogram or lettering comes over only if it is drawn on the piece; a piece drawn without one stays "
        "plain, with nothing added or invented. "
    )
    if keep and style == "illustrated":
        prompt = (
            f"The illustrated figure in image 1 is already dressed. Add {wear} to their outfit "
            "(each piece is shown on a plain grey backdrop, which is not part of it). "
            "A new piece replaces only what it covers (new shoes replace the shoes, a new top replaces the top); "
            "every other piece they wear stays exactly as it is: same garment, cut, colour and pattern. "
            + faithful
            + ("The bag hangs from the shoulder or the hand. " if bag else "")
            + f"Add nothing else. Keep the figure's face, hair, body, pose and framing exactly the same, drawn as {STYLE}. "
            "Full body from head to feet, plain white background, no added text."
        )
    elif keep:
        prompt = (
            f"The person in image 1 is already dressed. Add {wear} to their outfit, replacing only what each piece covers. "
            + faithful
            + "Keep every other piece of clothing, the face, hair, body shape and pose exactly the same. "
            "Full body, plain white background."
        )
    elif style == "illustrated":
        prompt = (
            f"The illustrated figure in image 1 now wears {wear}, replacing the plain basics they wear now "
            "(each piece is shown on a plain grey backdrop, which is not part of it). "
            + faithful
            + "Let the clothes drape naturally on the body. "
            + ("The bag hangs from the shoulder or the hand. " if bag else "Add nothing that is not in the images: no bag, no jewellery. ")
            + 
            f"Keep the figure's face, hair, body, pose and framing exactly the same, and draw everything as {STYLE}. "
            "Full body from head to feet, plain white background, no added text."
        )
    else:
        prompt = (
            f"The person in image 1 now wears {wear}, replacing their clothes. "
            + faithful
            + "Keep the person's face, hair, body shape and pose exactly the same. "
            "Full body, plain white background."
        )
    result = edit(
        images,
        prompt,
        person.width,
        person.height,
        seed,
        "low quality, blurry, distorted, extra limbs, text, watermark",
        steps=TRYON_STEPS,
        area=TRYON_AREA,
    )
    print(f"tryon: {len(pieces)} pieces{' added' if keep else ''}, {time.time() - started:.1f}s on the GPU", flush=True)
    return result


# The camera goes once round the figure, clockwise from the front.
ANGLES = (
    "front-right quarter view",
    "right side view",
    "back-right quarter view",
    "back view",
    "back-left quarter view",
    "left side view",
    "front-left quarter view",
)


@spaces.GPU(duration=150, size="xlarge")
def turnaround(image: Image.Image, seed: int = 0) -> Image.Image:
    """Eight views of the figure in one strip, left to right: the front as given, then round clockwise."""
    if image is None:
        raise gr.Error("Send a figure.")
    if BACKEND == "klein":
        raise gr.Error("The turntable needs the qwen backend.")
    # Small views: the turntable shows them a few hundred px tall, and they draw ~1.7x faster.
    front = fit(image, 768)
    frames = [front]
    pipe.set_adapters(["lightning", "angles"], adapter_weights=[1.0, 0.9])
    for angle in ANGLES:
        frames.append(
            pipe(
                image=[front],
                prompt=f"<sks> {angle} eye-level shot medium shot",
                width=front.width,
                height=front.height,
                num_inference_steps=8,
                true_cfg_scale=1.0,
                generator=generator(seed),
            ).images[0]
        )
    strip = Image.new("RGB", (front.width * len(frames), front.height), "white")
    for at, frame in enumerate(frames):
        strip.paste(frame.convert("RGB").resize(front.size), (at * front.width, 0))
    return strip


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
    with gr.Tab("Turntable"):
        with gr.Row():
            turn_in = gr.Image(type="pil", label="Figure, front")
            turn_out = gr.Image(type="pil", label="Eight views")
        turn_seed = gr.Number(value=0, precision=0, label="Seed (-1 random)")
        gr.Button("Turn").click(turnaround, [turn_in, turn_seed], turn_out, api_name="turnaround")
    with gr.Tab("Try-on"):
        with gr.Row():
            on_person = gr.Image(type="pil", label="Person")
            on_first = gr.Image(type="pil", label="Top or dress")
            on_second = gr.Image(type="pil", label="Second piece (optional)")
            on_third = gr.Image(type="pil", label="Third piece (optional)")
            on_out = gr.Image(type="pil", label="Result")
        with gr.Row():
            on_first_name = gr.Textbox(value="black sweater", label="First")
            on_second_name = gr.Textbox(value="black skirt", label="Second")
            on_third_name = gr.Textbox(value="black shoes", label="Third")
            on_seed = gr.Number(value=0, precision=0, label="Seed (-1 random)")
            on_style = gr.Dropdown(list(STYLES), value="illustrated", label="Style")
            on_keep = gr.Checkbox(value=False, label="Add to what the person wears")
        gr.Button("Try on").click(
            tryon,
            [on_person, on_first, on_second, on_third, on_first_name, on_second_name, on_third_name, on_seed, on_style, on_keep],
            on_out,
            api_name="tryon",
        )

demo.queue(max_size=8).launch()
