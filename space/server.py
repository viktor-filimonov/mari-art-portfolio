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
                  studio shot by the GPU Space (FLUX.2-klein + try-off LoRA), then
                  cut from its white background with BiRefNet
GET  /api/health  reply: {"ok": true, ...}
"""

import contextlib
import io
import os
import inspect
import tempfile
import threading
import time

import numpy as np
import onnxruntime as ort
from PIL import Image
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
NOUNS = {"top": "top", "skirt": "skirt", "pants": "pants", "dress": "dress", "shoes": "pair of shoes", "bag": "handbag"}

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
            _gpu = Client(GPU_SPACE, **{key: HF_TOKEN}, verbose=False)
        return _gpu


def trimmed(rgba: Image.Image, margin: float = 0.04) -> Image.Image:
    box = rgba.getchannel("A").point(lambda a: 255 if a > 24 else 0).getbbox()
    if not box:
        return rgba
    pad = int(max(box[2] - box[0], box[3] - box[1]) * margin)
    return rgba.crop((max(0, box[0] - pad), max(0, box[1] - pad), min(rgba.width, box[2] + pad), min(rgba.height, box[3] + pad)))


def studio(image: Image.Image, kind: str, color: str) -> Image.Image:
    from gradio_client import handle_file

    noun = NOUNS.get(kind, "outfit")
    garment = f"{color} {noun}".strip() if color else noun
    photo = image.convert("RGB")
    photo.thumbnail((1024, 1024))
    with tempfile.NamedTemporaryFile(suffix=".jpg") as source:
        photo.save(source.name, "JPEG", quality=92)
        result = gpu_client().predict(handle_file(source.name), garment, 28, 5.0, 0, api_name="/tryoff")
    path = result if isinstance(result, str) else (result.get("path") if isinstance(result, dict) else result[0])
    shot = Image.open(path).convert("RGB")
    with _run_lock:
        alpha = matte(shot)
    rgba = shot.copy()
    rgba.putalpha(alpha)
    return trimmed(rgba)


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
        out = await run_in_threadpool(studio, image, kind, color)
    except Exception as error:
        print("studio failed:", repr(error)[:500], flush=True)
        return JSONResponse({"error": "the studio step failed", "detail": str(error)[:300]}, status_code=502)
    buffer = io.BytesIO()
    out.save(buffer, "PNG")
    return Response(
        buffer.getvalue(),
        media_type="image/png",
        headers={"X-Studio-Seconds": f"{time.time() - started:.1f}", "Cache-Control": "no-store"},
    )


async def health(_: Request) -> Response:
    return JSONResponse({"ok": True, "model": os.path.basename(MODEL), "loaded": _session is not None})


def warm() -> None:
    # Load the model in the background so the first photo does not wait for it.
    try:
        session()
    except Exception as error:  # the health route still answers; the first request retries
        print("model failed to load:", error, flush=True)


@contextlib.asynccontextmanager
async def lifespan(_: Starlette):
    threading.Thread(target=warm, daemon=True).start()
    yield


routes = [
    Route("/api/matte", matte_route, methods=["POST"]),
    Route("/api/studio", studio_route, methods=["POST"]),
    Route("/api/health", health, methods=["GET"]),
]
if os.path.isdir(STATIC):
    routes.append(Mount("/", StaticFiles(directory=STATIC, html=True), name="app"))

app = Starlette(
    routes=routes,
    middleware=[Middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["GET", "POST"], expose_headers=["X-Matte-Seconds", "X-Studio-Seconds"])],
    lifespan=lifespan,
)
