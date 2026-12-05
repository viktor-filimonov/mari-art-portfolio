"""
Wardrobe server for a Hugging Face Space.

Serves the web build of the app from ./static and runs one model the browser
cannot: BiRefNet-lite, which cuts the person out of a photo far more cleanly
than MODNet but needs more memory than WebAssembly allows.

POST /api/matte   body: an image (JPEG or PNG)
                  reply: a greyscale PNG of the same size, white = person
POST /api/studio?kind=skirt&color=black
                  body: the outfit photo
                  reply: a PNG with transparency: that garment alone, redrawn as a
                  studio shot by the GPU Space (space-gpu/app.py), then
                  cut from its white background with BiRefNet
POST /api/tryon   JSON {person, top, bottom?, top_name, bottom_name?}, images as
                  data URLs: the person redrawn wearing the pieces (GPU Space),
                  cut out with BiRefNet; a PNG with transparency
POST /api/avatar  body: a photo or cutout of the person
                  reply: a PNG with transparency, the same size as the photo: the
                  person redrawn as the app's illustrated figure in plain basics
POST /api/turnaround  body: the figure (a cutout, ideally the drawn one)
                  reply: a JPEG strip of 8 views on white, 576x768 each, front first and
                  then round clockwise; X-Frames gives the count
Studio and try-on take style=illustrated (the default) or style=photo.
GET  /api/health  reply: {"ok": true, ...}
"""

import base64
import contextlib
import hashlib
import io
import json
import os
import inspect
import tempfile
import threading
import time

import numpy as np
import onnxruntime as ort
from PIL import Image, ImageDraw
from starlette.applications import Starlette
from starlette.concurrency import run_in_threadpool
from starlette.middleware import Middleware
from starlette.middleware.cors import CORSMiddleware
from starlette.requests import Request
from starlette.responses import JSONResponse, Response
from starlette.routing import Mount, Route
from starlette.staticfiles import StaticFiles

HERE = os.path.dirname(os.path.abspath(__file__))
MODEL = os.environ.get("MATTE_MODEL", os.path.join(HERE, "models", "birefnet_lite.onnx"))
STATIC = os.path.join(HERE, "static")
SIDE = 1024  # the export takes a fixed 1024x1024 input
MAX_BYTES = 12 * 1024 * 1024
MEAN = np.array([0.485, 0.456, 0.406], np.float32)
STD = np.array([0.229, 0.224, 0.225], np.float32)

GPU_SPACE = os.environ.get("GPU_SPACE", "vfilimonov/wardrobe-gpu")
HF_TOKEN = os.environ.get("HF_TOKEN")
# Garment words the try-off LoRA understands, by the app's piece kind.
NOUNS = {
    "top": "top",
    "skirt": "skirt",
    "pants": "pants",
    "dress": "dress",
    "jacket": "jacket",
    "shoes": "pair of shoes",
    "bag": "handbag",
}

STYLES = ("illustrated", "photo")

_session = None
_gpu = None
_lock = threading.Lock()
# One photo at a time: a second run in parallel only doubles memory on a small CPU box.
_run_lock = threading.Lock()


def session() -> ort.InferenceSession:
    global _session
    with _lock:
        if _session is None:
            options = ort.SessionOptions()
            options.intra_op_num_threads = os.cpu_count() or 2
            options.log_severity_level = 3
            _session = ort.InferenceSession(MODEL, options, providers=["CPUExecutionProvider"])
        return _session


def matte(image: Image.Image) -> Image.Image:
    """Soft person matte for an RGB image, at the image's own size."""
    rgb = image.convert("RGB")
    x = np.asarray(rgb.resize((SIDE, SIDE), Image.BILINEAR), np.float32) / 255.0
    x = ((x - MEAN) / STD).transpose(2, 0, 1)[None]
    model = session()
    outputs = model.run(None, {model.get_inputs()[0].name: x})
    logits = np.squeeze(outputs[-1]).astype(np.float32)
    alpha = 1.0 / (1.0 + np.exp(-logits))
    small = Image.fromarray((alpha.clip(0, 1) * 255).astype(np.uint8), "L")
    return small.resize(rgb.size, Image.BILINEAR)


async def matte_route(request: Request) -> Response:
    body = await request.body()
    if not body:
        return JSONResponse({"error": "send an image as the request body"}, status_code=400)
    if len(body) > MAX_BYTES:
        return JSONResponse({"error": "image too large"}, status_code=413)
    try:
        image = Image.open(io.BytesIO(body))
        image.load()
    except Exception:
        return JSONResponse({"error": "not an image"}, status_code=400)
    started = time.time()
    out = await run_in_threadpool(_matte_locked, image)
    buffer = io.BytesIO()
    out.save(buffer, "PNG", optimize=False)
    return Response(
        buffer.getvalue(),
        media_type="image/png",
        headers={"X-Matte-Seconds": f"{time.time() - started:.1f}", "Cache-Control": "no-store"},
    )


def _matte_locked(image: Image.Image) -> Image.Image:
    with _run_lock:
        return matte(image)


def gpu_client():
    global _gpu
    with _lock:
        if _gpu is None:
            from gradio_client import Client

            key = "token" if "token" in inspect.signature(Client).parameters else "hf_token"
            # With HF_TOKEN the calls count against the owner's ZeroGPU quota; without it, as anonymous.
            _gpu = Client(GPU_SPACE, **({key: HF_TOKEN} if HF_TOKEN else {}), verbose=False)
        return _gpu


def trimmed(rgba: Image.Image, margin: float = 0.04) -> Image.Image:
    box = rgba.getchannel("A").point(lambda a: 255 if a > 24 else 0).getbbox()
    if not box:
        return rgba
    pad = int(max(box[2] - box[0], box[3] - box[1]) * margin)
    return rgba.crop((max(0, box[0] - pad), max(0, box[1] - pad), min(rgba.width, box[2] + pad), min(rgba.height, box[3] + pad)))


def on_white(image: Image.Image) -> Image.Image:
    if image.mode in ("RGBA", "LA", "P"):
        image = image.convert("RGBA")
        plate = Image.new("RGB", image.size, (255, 255, 255))
        plate.paste(image, (0, 0), image)
        return plate
    return image.convert("RGB")


def result_path(result) -> str:
    return result if isinstance(result, str) else (result.get("path") if isinstance(result, dict) else result[0])


def despeckled(alpha: Image.Image, keep: float = 0.03) -> Image.Image:
    """The matte without the loose specks it leaves around a drawing: on a small copy, every
    connected patch smaller than `keep` of the largest one is dropped."""
    side = 256
    small = alpha.resize((side, max(1, round(side * alpha.height / alpha.width))), Image.BILINEAR)
    solid = np.asarray(small) > 40
    h, w = solid.shape
    label = np.zeros((h, w), np.int32)
    sizes = [0]
    for y0 in range(h):
        for x0 in range(w):
            if not solid[y0, x0] or label[y0, x0]:
                continue
            sizes.append(0)
            current = len(sizes) - 1
            stack = [(y0, x0)]
            label[y0, x0] = current
            while stack:
                y, x = stack.pop()
                sizes[current] += 1
                for ny, nx in ((y - 1, x), (y + 1, x), (y, x - 1), (y, x + 1)):
                    if 0 <= ny < h and 0 <= nx < w and solid[ny, nx] and not label[ny, nx]:
                        label[ny, nx] = current
                        stack.append((ny, nx))
    if len(sizes) <= 2:
        return alpha
    largest = max(sizes)
    kept = np.array([size >= keep * largest for size in sizes])
    kept[0] = False
    mask = Image.fromarray((kept[label] * 255).astype(np.uint8), "L").resize(alpha.size, Image.BILINEAR)
    # Grow the kept area a little so soft edges of the piece itself survive.
    from PIL import ImageFilter

    mask = mask.filter(ImageFilter.MaxFilter(9))
    return Image.fromarray((np.asarray(alpha, np.float32) * (np.asarray(mask, np.float32) / 255)).astype(np.uint8), "L")


def cut_out(shot: Image.Image, trim: bool = True) -> Image.Image:
    with _run_lock:
        alpha = despeckled(matte(shot))
    rgba = shot.convert("RGB")
    rgba.putalpha(alpha)
    return trimmed(rgba) if trim else rgba


def style_of(value: str | None) -> str:
    return value if value in STYLES else "illustrated"


def figure(person: Image.Image) -> Image.Image:
    """The person redrawn as the app's figure, in the photo's proportions so the app's slots still fit."""
    from gradio_client import handle_file

    size = person.size
    picture = on_white(person)
    picture.thumbnail((1024, 1024))
    with tempfile.NamedTemporaryFile(suffix=".jpg") as source:
        picture.save(source.name, "JPEG", quality=92)
        result = gpu_client().predict(handle_file(source.name), 0, api_name="/avatar")
    drawn = Image.open(result_path(result)).convert("RGB")
    # Drawn at full size (small cutouts are scaled up), then set back to the cutout's exact proportions.
    drawn = drawn.resize((max(1, round(drawn.height * size[0] / size[1])), drawn.height), Image.LANCZOS)
    return cut_out(drawn, trim=False)


BACKDROP = (214, 214, 214)


def on_grey(image: Image.Image) -> Image.Image:
    """A piece on a plain grey backdrop: cut out pieces by their alpha, drawings on white by filling the
    white that reaches the edges."""
    if image.mode in ("RGBA", "LA") or (image.mode == "P" and "transparency" in image.info):
        rgba = image.convert("RGBA")
        plate = Image.new("RGB", rgba.size, BACKDROP)
        plate.paste(rgba, mask=rgba.getchannel("A"))
        return plate
    picture = image.convert("RGB")
    w, h = picture.size
    for corner in ((0, 0), (w - 1, 0), (0, h - 1), (w - 1, h - 1)):
        if min(picture.getpixel(corner)) >= 225:
            ImageDraw.floodfill(picture, corner, BACKDROP, thresh=24)
    return picture


def tryon(person: Image.Image, pieces: list[tuple[Image.Image, str]], style: str = "illustrated", keep: bool = False) -> Image.Image:
    """The person redrawn wearing up to three pieces, a top or dress first; with `keep`, the
    person is an earlier look and the pieces are added to it."""
    from gradio_client import handle_file

    pieces = pieces[:3]
    with tempfile.TemporaryDirectory() as folder:

        def sent(name: str, image: Image.Image):
            path = os.path.join(folder, f"{name}.jpg")
            # Pieces go on grey, so a white piece drawn on white keeps its colour; the person stays on white.
            picture = on_white(image) if name == "person" else on_grey(image)
            picture.thumbnail((768, 768))
            picture.save(path, "JPEG", quality=90)
            return handle_file(path)

        images = [sent(f"piece{at}", image) for at, (image, _) in enumerate(pieces)]
        names = [name for _, name in pieces]
        images += [None] * (3 - len(images))
        names += [""] * (3 - len(names))
        result = gpu_client().predict(sent("person", person), *images, *names, 0, style, keep, api_name="/tryon")
    drawn = Image.open(result_path(result))
    # A drawing comes back on plain white, which the app clears itself; that saves a slow cutout here.
    return drawn.convert("RGB") if style == "illustrated" else cut_out(drawn)


def from_data_url(value: str | None) -> Image.Image | None:
    if not value:
        return None
    raw = base64.b64decode(value.split(",", 1)[-1])
    image = Image.open(io.BytesIO(raw))
    image.load()
    return image


def plain(text: str | None, limit: int = 60) -> str:
    return "".join(ch for ch in (text or "") if ch.isalnum() or ch in " -")[:limit].strip().lower()


# Looks already drawn, by the exact request, so the same look asked for again (from another
# device, or after the browser forgot it) comes back at once. Kept on disk until a restart.
LOOKS_DIR = os.path.join(tempfile.gettempdir(), "looks")
LOOKS_KEPT = 400


def drawn_before(key: str) -> tuple[bytes, str] | None:
    for ext, media in (("jpg", "image/jpeg"), ("png", "image/png")):
        path = os.path.join(LOOKS_DIR, f"{key}.{ext}")
        if os.path.exists(path):
            with open(path, "rb") as file:
                return file.read(), media
    return None


def remember_look(key: str, data: bytes, media: str) -> None:
    try:
        os.makedirs(LOOKS_DIR, exist_ok=True)
        with open(os.path.join(LOOKS_DIR, f"{key}.{'jpg' if media == 'image/jpeg' else 'png'}"), "wb") as file:
            file.write(data)
        kept = sorted(os.scandir(LOOKS_DIR), key=lambda entry: entry.stat().st_mtime)
        for entry in kept[:-LOOKS_KEPT]:
            os.remove(entry.path)
    except OSError as error:
        print("could not keep the look:", error, flush=True)


async def tryon_route(request: Request) -> Response:
    """JSON {person, pieces: [{image, name}], style, keep}; keep means the person is an earlier look to add to.
    The older {top, bottom, top_name, bottom_name} works too."""
    body = await request.body()
    if not body or len(body) > 4 * MAX_BYTES:
        return JSONResponse({"error": "send JSON with a person and pieces"}, status_code=400)
    key = hashlib.sha256(body).hexdigest()[:40]
    known = drawn_before(key)
    if known:
        return Response(known[0], media_type=known[1], headers={"X-Tryon-Seconds": "0", "X-Tryon-Kept": "1", "Cache-Control": "no-store"})
    try:
        data = json.loads(body)
        person = from_data_url(data.get("person"))
        listed = data.get("pieces") or [
            {"image": data.get("top"), "name": data.get("top_name")},
            {"image": data.get("bottom"), "name": data.get("bottom_name")},
        ]
        pieces = [(from_data_url(entry.get("image")), plain(entry.get("name")) or "piece") for entry in listed[:3] if entry.get("image")]
    except Exception:
        return JSONResponse({"error": "bad JSON or image"}, status_code=400)
    if person is None or not pieces:
        return JSONResponse({"error": "a person and at least one piece are required"}, status_code=400)
    started = time.time()
    if os.environ.get("LOG_PREVIEWS"):
        log_image("tryon-in-person", person, 0)
        for at, (image, name) in enumerate(pieces):
            log_image(f"tryon-in-{at}-{name.replace(' ', '_')}", image, 0)
    try:
        out = await run_in_threadpool(tryon, person, pieces, style_of(data.get("style")), data.get("keep") is True)
    except Exception as error:
        print("tryon failed:", repr(error)[:500], flush=True)
        return JSONResponse({"error": "the try-on step failed", "detail": str(error)[:300]}, status_code=502)
    if os.environ.get("LOG_PREVIEWS"):
        log_image("tryon-out", out, time.time() - started)
    buffer = io.BytesIO()
    if out.mode == "RGB":
        out.save(buffer, "JPEG", quality=92)
    else:
        out.save(buffer, "PNG")
    remember_look(key, buffer.getvalue(), "image/jpeg" if out.mode == "RGB" else "image/png")
    return Response(
        buffer.getvalue(),
        media_type="image/jpeg" if out.mode == "RGB" else "image/png",
        headers={"X-Tryon-Seconds": f"{time.time() - started:.1f}", "Cache-Control": "no-store"},
    )


def studio(
    image: Image.Image, kind: str, color: str, style: str = "illustrated", seed: int = 0, garment: str | None = None
) -> Image.Image:
    from gradio_client import handle_file

    noun = NOUNS.get(kind, "outfit")
    garment = garment or (f"{color} {noun}".strip() if color else noun)
    photo = image.convert("RGB")
    photo.thumbnail((1024, 1024))
    with tempfile.NamedTemporaryFile(suffix=".jpg") as source:
        photo.save(source.name, "JPEG", quality=92)
        result = gpu_client().predict(handle_file(source.name), garment, seed, style, api_name="/tryoff")
    drawn = Image.open(result_path(result))
    # A drawing comes back on plain white, which the app clears itself; that saves a slow cutout here.
    return drawn.convert("RGB") if style == "illustrated" else cut_out(drawn)


async def studio_route(request: Request) -> Response:
    body = await request.body()
    if not body or len(body) > MAX_BYTES:
        return JSONResponse({"error": "send one image up to 12 MB"}, status_code=400)
    try:
        image = Image.open(io.BytesIO(body))
        image.load()
    except Exception:
        return JSONResponse({"error": "not an image"}, status_code=400)
    kind = request.query_params.get("kind", "")
    color = "".join(ch for ch in request.query_params.get("color", "") if ch.isalpha())[:20].lower()
    started = time.time()
    try:
        seed = int(request.query_params.get("seed", "0")) if request.query_params.get("seed", "0").isdigit() else 0
        out = await run_in_threadpool(studio, image, kind, color, style_of(request.query_params.get("style")), seed % 2**31)
    except Exception as error:
        print("studio failed:", repr(error)[:500], flush=True)
        return JSONResponse({"error": "the studio step failed", "detail": str(error)[:300]}, status_code=502)
    buffer = io.BytesIO()
    out.save(buffer, "JPEG", quality=92) if out.mode == "RGB" else out.save(buffer, "PNG")
    return Response(
        buffer.getvalue(),
        media_type="image/jpeg" if out.mode == "RGB" else "image/png",
        headers={"X-Studio-Seconds": f"{time.time() - started:.1f}", "Cache-Control": "no-store"},
    )


async def avatar_route(request: Request) -> Response:
    body = await request.body()
    if not body or len(body) > MAX_BYTES:
        return JSONResponse({"error": "send one image up to 12 MB"}, status_code=400)
    try:
        image = Image.open(io.BytesIO(body))
        image.load()
    except Exception:
        return JSONResponse({"error": "not an image"}, status_code=400)
    started = time.time()
    try:
        out = await run_in_threadpool(figure, image)
    except Exception as error:
        print("avatar failed:", repr(error)[:500], flush=True)
        return JSONResponse({"error": "the figure step failed", "detail": str(error)[:300]}, status_code=502)
    buffer = io.BytesIO()
    out.save(buffer, "PNG")
    return Response(
        buffer.getvalue(),
        media_type="image/png",
        headers={"X-Avatar-Seconds": f"{time.time() - started:.1f}", "Cache-Control": "no-store"},
    )


FRAME = (576, 768)


def staged(figure_image: Image.Image) -> Image.Image:
    """The figure on a white 3:4 card, standing on the same line in every frame."""
    rgba = trimmed(figure_image.convert("RGBA"), 0) if figure_image.mode in ("RGBA", "LA", "P") else figure_image.convert("RGBA")
    k = min(FRAME[0] * 0.8 / rgba.width, FRAME[1] * 0.9 / rgba.height)
    rgba = rgba.resize((max(1, round(rgba.width * k)), max(1, round(rgba.height * k))), Image.LANCZOS)
    card = Image.new("RGB", FRAME, (255, 255, 255))
    card.paste(rgba, ((FRAME[0] - rgba.width) // 2, FRAME[1] - rgba.height - round(FRAME[1] * 0.04)), rgba)
    return card


def turnaround(figure_image: Image.Image) -> Image.Image:
    from gradio_client import handle_file

    with tempfile.NamedTemporaryFile(suffix=".png") as source:
        staged(figure_image).save(source.name, "PNG")
        result = gpu_client().predict(handle_file(source.name), 0, api_name="/turnaround")
    return Image.open(result_path(result)).convert("RGB")


async def turnaround_route(request: Request) -> Response:
    body = await request.body()
    if not body or len(body) > MAX_BYTES:
        return JSONResponse({"error": "send one image up to 12 MB"}, status_code=400)
    try:
        image = Image.open(io.BytesIO(body))
        image.load()
    except Exception:
        return JSONResponse({"error": "not an image"}, status_code=400)
    started = time.time()
    try:
        strip = await run_in_threadpool(turnaround, image)
    except Exception as error:
        print("turnaround failed:", repr(error)[:500], flush=True)
        return JSONResponse({"error": "the turntable step failed", "detail": str(error)[:300]}, status_code=502)
    buffer = io.BytesIO()
    strip.save(buffer, "JPEG", quality=88)
    return Response(
        buffer.getvalue(),
        media_type="image/jpeg",
        headers={
            "X-Frames": str(max(1, round(strip.width / (strip.height * FRAME[0] / FRAME[1])))),
            "X-Turn-Seconds": f"{time.time() - started:.1f}",
            "Cache-Control": "no-store",
        },
    )


async def health(_: Request) -> Response:
    return JSONResponse({"ok": True, "model": os.path.basename(MODEL), "loaded": _session is not None})


def log_image(name: str, image: Image.Image, seconds: float, full: bool = False) -> None:
    """A small JPEG in the run log, so the steps can be checked without opening the app;
    with full, the image itself as a WebP with transparency."""
    buffer = io.BytesIO()
    if full:
        image.convert("RGBA").save(buffer, "WEBP", quality=90, method=6)
    else:
        small = image.convert("RGBA")
        plate = Image.new("RGB", small.size, (241, 240, 238))
        plate.paste(small, (0, 0), small)
        plate.thumbnail((360, 360))
        plate.save(buffer, "JPEG", quality=80)
    text = base64.b64encode(buffer.getvalue()).decode()
    print(f"SELFTEST-BEGIN {name} {seconds:.1f}s", flush=True)
    for at in range(0, len(text), 900):
        print("SELFTEST-DATA " + text[at : at + 900], flush=True)
    print(f"SELFTEST-END {name}", flush=True)


def self_test() -> None:
    """Runs when the SELFTEST variable is set: the studio and try-on steps on the shipped closet."""
    seed_dir = os.path.join(STATIC, "seed")
    try:
        seed = json.load(open(os.path.join(seed_dir, "seed.json")))
        avatar = Image.open(os.path.join(seed_dir, seed["avatar"]["file"]))
        items = seed["items"]

        def item(category: str):
            found = next((entry for entry in items if entry["category"] == category), None)
            return (Image.open(os.path.join(seed_dir, found["file"])), found["colors"][0]) if found else (None, "")

        top, top_color = item("top")
        bottom, bottom_color = item("bottom")
        drawn: dict[str, Image.Image] = {}

        def keep(name: str, image: Image.Image) -> Image.Image:
            drawn[name] = image
            return image

        jobs = [
            ("figure", lambda: keep("figure", figure(avatar))),
            ("drawn-top", lambda: keep("top", studio(on_white(top), "top", top_color))),
            ("drawn-skirt", lambda: keep("skirt", studio(on_white(bottom), "skirt", bottom_color))),
            (
                "drawn-figure-dressed",
                lambda: tryon(
                    drawn.get("figure", avatar),
                    [(drawn.get("top", top), f"{top_color} top"), (drawn.get("skirt", bottom), f"{bottom_color} skirt")],
                ),
            ),
            ("photo-top", lambda: studio(on_white(top), "top", top_color, "photo")),
            ("photo-tryon", lambda: tryon(avatar, [(top, f"{top_color} top"), (bottom, f"{bottom_color} skirt")], "photo")),
        ]
    except Exception as error:
        print("SELFTEST-ERROR setup", repr(error)[:300], flush=True)
        return
    for name, job in jobs:
        started = time.time()
        try:
            log_image(name, job(), time.time() - started)
        except Exception as error:
            print(f"SELFTEST-ERROR {name} after {time.time() - started:.0f}s:", repr(error)[:400], flush=True)
    print("SELFTEST-DONE", flush=True)


def redraw_seed() -> None:
    """Runs when REDRAW_SEED is set: draws the shipped closet from its source photos in seed-src/
    (jobs.json lists them) and prints each drawing in full to the run log, to be put in the seed."""
    folder = os.path.join(HERE, "seed-src")
    try:
        jobs = json.load(open(os.path.join(folder, "jobs.json")))
    except Exception as error:
        print("REDRAW-ERROR setup", repr(error)[:300], flush=True)
        return
    made: dict[str, Image.Image] = {}
    for job in jobs:
        started = time.time()
        try:
            if job["source"].startswith("out:"):
                # An earlier job's drawing, to dress further.
                source = made[job["source"][4:]]
            else:
                source = Image.open(os.path.join(folder if "/" not in job["source"] else HERE, job["source"]))
                source.load()
            if job.get("pieces"):
                pieces = [
                    (made[path[4:]] if path.startswith("out:") else Image.open(os.path.join(HERE, path)), name)
                    for path, name in job["pieces"]
                ]
                out = tryon(source, pieces, job.get("style", "illustrated"), bool(job.get("keep")))
            elif job.get("turn"):
                out = turnaround(source)
            elif job.get("figure"):
                out = figure(source)
            else:
                out = studio(source, job.get("kind", ""), "", "illustrated", 0, job.get("garment"))
            made[job["out"]] = out
            log_image(job["out"], out, time.time() - started, full=True)
        except Exception as error:
            print(f"SELFTEST-ERROR {job.get('out')} after {time.time() - started:.0f}s:", repr(error)[:400], flush=True)
    print("SELFTEST-DONE", flush=True)


def warm() -> None:
    # Load the model in the background so the first photo does not wait for it.
    try:
        session()
    except Exception as error:  # the health route still answers; the first request retries
        print("model failed to load:", error, flush=True)
    if os.environ.get("REDRAW_SEED"):
        redraw_seed()
    elif os.environ.get("SELFTEST"):
        self_test()


@contextlib.asynccontextmanager
async def lifespan(_: Starlette):
    threading.Thread(target=warm, daemon=True).start()
    yield


routes = [
    Route("/api/matte", matte_route, methods=["POST"]),
    Route("/api/studio", studio_route, methods=["POST"]),
    Route("/api/tryon", tryon_route, methods=["POST"]),
    Route("/api/avatar", avatar_route, methods=["POST"]),
    Route("/api/turnaround", turnaround_route, methods=["POST"]),
    Route("/api/health", health, methods=["GET"]),
]
if os.path.isdir(STATIC):
    routes.append(Mount("/", StaticFiles(directory=STATIC, html=True), name="app"))

app = Starlette(
    routes=routes,
    middleware=[Middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["GET", "POST"], expose_headers=["X-Matte-Seconds", "X-Studio-Seconds", "X-Tryon-Seconds", "X-Avatar-Seconds", "X-Frames", "X-Turn-Seconds"])],
    lifespan=lifespan,
)
