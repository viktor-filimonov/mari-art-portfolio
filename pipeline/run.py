#!/usr/bin/env python3
"""Wardrobe pipeline spike.

Resize the long edge to about 1280, cut the garment out, then make one
structured tag call. A second call runs only when the crop disagrees with
that first reading. Beautify stays behind --beautify and is never automatic.

On this Linux runner Apple Vision and ML Kit are unavailable. The cutout is
a local luminance fallback (MIT-safe, no model weights). A device adapter is
marked for a later on-device Vision / ML Kit call. fal SAM 3 is attempted
only when the mask is empty, and this script does not call paid APIs.

If GEMINI_API_KEY is missing, tags come from a deterministic local stub and
the run prints that live tags were skipped.
"""

from __future__ import annotations

import argparse
import json
import os
import sys
from collections import Counter
from pathlib import Path

from PIL import Image

LONG_EDGE = 1280
TAG_MODEL = "gemini-2.5-flash-lite"
BEAUTIFY_MODEL = "gemini-2.5-flash-image"

# One structured JSON call shape for Gemini Flash-Lite.
TAG_SCHEMA = {
    "type": "object",
    "properties": {
        "items": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {
                    "category": {
                        "type": "string",
                        "enum": [
                            "top",
                            "bottom",
                            "dress",
                            "outerwear",
                            "shoes",
                            "bag",
                            "accessory",
                        ],
                    },
                    "colors": {"type": "array", "items": {"type": "string"}},
                    "pattern": {"type": "string"},
                    "season": {
                        "type": "string",
                        "enum": ["spring", "summer", "autumn", "winter", "all"],
                    },
                    "formality": {
                        "type": "string",
                        "enum": ["casual", "smart", "formal"],
                    },
                },
                "required": ["category", "colors", "pattern", "season", "formality"],
            },
        }
    },
    "required": ["items"],
}

SEASON_BY_COLOR = {
    "black": "all",
    "navy": "summer",
    "blue": "summer",
    "cream": "summer",
    "beige": "spring",
    "white": "summer",
    "grey": "autumn",
    "oxblood": "autumn",
    "red": "autumn",
    "brown": "autumn",
    "green": "spring",
    "pink": "spring",
}


class DeviceCutoutAdapter:
    """Apple Vision on iOS, ML Kit subject segmentation on Android.

    Not available on this Linux server. The script uses LocalLuminanceCutout
    instead. Do not pretend this adapter ran.
    """

    name = "device-vision-or-mlkit"

    def available(self) -> bool:
        return False


class FalSam3Adapter:
    """fal SAM 3. Called only when the local mask is empty.

    Requires FAL_KEY. This spike never performs the HTTP call.
    """

    name = "fal-sam3"

    def available(self) -> bool:
        return bool(os.environ.get("FAL_KEY"))

    def cut(self, image: Image.Image) -> Image.Image | None:
        return None


def flat_pixels(image: Image.Image):
    reader = getattr(image, "get_flattened_data", None)
    if reader is not None:
        return list(reader())
    return list(image.getdata())


def resize_long_edge(image: Image.Image, edge: int = LONG_EDGE) -> Image.Image:
    image = image.convert("RGB")
    width, height = image.size
    long_side = max(width, height)
    if long_side <= edge:
        return image
    scale = edge / long_side
    return image.resize((max(1, int(width * scale)), max(1, int(height * scale))), Image.Resampling.LANCZOS)


def local_luminance_cutout(image: Image.Image) -> tuple[Image.Image | None, dict]:
    """Foreground is whatever differs from the corner color.

    Clearly marked server fallback. BiRefNet or SegFormer (MIT) can replace
    this later. RMBG-2.0 and AGPL models stay out.
    """
    small = image.copy()
    small.thumbnail((480, 480))
    width, height = small.size
    pixels = flat_pixels(small)
    corners = [pixels[0], pixels[width - 1], pixels[(height - 1) * width], pixels[-1]]
    background = tuple(sum(channel[index] for channel in corners) // 4 for index in range(3))
    alpha_values = []
    min_x, min_y, max_x, max_y = width, height, 0, 0
    count = 0
    for index, pixel in enumerate(pixels):
        distance = (
            abs(pixel[0] - background[0])
            + abs(pixel[1] - background[1])
            + abs(pixel[2] - background[2])
        )
        x, y = index % width, index // width
        if distance > 42:
            alpha_values.append(255)
            count += 1
            min_x, min_y = min(min_x, x), min(min_y, y)
            max_x, max_y = max(max_x, x), max(max_y, y)
        else:
            alpha_values.append(0)
    ratio = count / max(width * height, 1)
    meta = {"engine": "local-luminance", "foreground_ratio": round(ratio, 4)}
    if ratio < 0.02 or max_x <= min_x:
        meta["empty"] = True
        return None, meta
    mask = Image.new("L", (width, height))
    mask.putdata(alpha_values)
    mask = mask.resize(image.size, Image.Resampling.BILINEAR)
    rgba = image.convert("RGBA")
    rgba.putalpha(mask)
    scale_x = image.size[0] / width
    scale_y = image.size[1] / height
    pad = 12
    box = (
        max(0, int(min_x * scale_x) - pad),
        max(0, int(min_y * scale_y) - pad),
        min(image.size[0], int((max_x + 1) * scale_x) + pad),
        min(image.size[1], int((max_y + 1) * scale_y) + pad),
    )
    crop = rgba.crop(box)
    meta["empty"] = False
    meta["bbox"] = [box[0], box[1], box[2], box[3]]
    return crop, meta


def dominant_color(crop: Image.Image) -> str:
    sample = crop.convert("RGBA")
    sample.thumbnail((80, 80))
    totals = [0, 0, 0]
    count = 0
    for red, green, blue, alpha in flat_pixels(sample):
        if alpha < 40:
            continue
        totals[0] += red
        totals[1] += green
        totals[2] += blue
        count += 1
    if count == 0:
        return "grey"
    red, green, blue = (channel / count for channel in totals)
    if max(red, green, blue) < 45:
        return "black"
    if min(red, green, blue) > 210:
        return "white"
    if abs(red - green) < 18 and abs(green - blue) < 18:
        return "grey" if red < 170 else "cream" if red > 200 else "beige"
    if red > 90 and green < 70 and blue < 80 and red > green + 30:
        return "oxblood" if red < 160 else "red"
    if blue > red and blue > green and blue > 70:
        return "navy" if red < 80 else "blue"
    if red > 150 and green > 120 and blue < 170:
        return "cream" if red > 190 else "beige"
    if green > red and green > blue:
        return "green"
    if red > 160 and blue > 140 and green < 160:
        return "pink"
    if red > 80 and green > 50 and blue < 80:
        return "brown"
    return "beige"


def color_category(color: str) -> str:
    """First-call prior. Black reads as outerwear, which the crop may reject."""
    if color == "black":
        return "outerwear"
    if color in ("navy", "blue"):
        return "top"
    if color in ("cream", "white", "beige", "pink"):
        return "dress"
    if color in ("oxblood", "red", "brown", "grey"):
        return "bottom"
    return "top"


def geometry_category(crop: Image.Image) -> str:
    """Read the cutout's shape. This is the crop check against the first call."""
    width, height = crop.size
    aspect = height / max(width, 1)
    area = width * height
    if aspect >= 2.8:
        return "dress"
    if aspect >= 1.75:
        return "bottom"
    if 1.4 <= aspect < 1.75 and area < 320_000:
        return "bag"
    if area < 250_000 and aspect < 1.35:
        return "shoes"
    if aspect >= 1.15 and width >= 520:
        return "bottom"
    return "top"


def pattern_name(crop: Image.Image) -> str:
    sample = crop.convert("L")
    sample.thumbnail((64, 64))
    pixels = flat_pixels(sample)
    width = sample.size[0]
    if width < 8 or not pixels:
        return "solid"
    mid = pixels[(sample.size[1] // 2) * width : (sample.size[1] // 2) * width + width]
    if not mid:
        return "solid"
    mean = sum(mid) / len(mid)
    variance = sum((value - mean) ** 2 for value in mid) / len(mid)
    return "striped" if variance > 380 else "solid"


def formality_for(category: str, color: str) -> str:
    if category == "dress":
        return "formal"
    if category in ("shoes", "bag", "outerwear") or color == "oxblood":
        return "smart"
    return "casual"


def stub_tag(crop: Image.Image, category: str) -> dict:
    color = dominant_color(crop)
    return {
        "category": category,
        "colors": [color],
        "pattern": pattern_name(crop),
        "season": SEASON_BY_COLOR.get(color, "all"),
        "formality": formality_for(category, color),
    }


def flash_lite_request(image_path: Path) -> dict:
    """Request body for one Flash-Lite JSON call. Not sent by this spike."""
    return {
        "model": TAG_MODEL,
        "generationConfig": {
            "responseMimeType": "application/json",
            "responseSchema": TAG_SCHEMA,
        },
        "contents": [
            {
                "role": "user",
                "parts": [
                    {"text": "List the garments in this photo. Tags only, no prose."},
                    {"inline_data": {"mime_type": "image/jpeg", "path": str(image_path)}},
                ],
            }
        ],
    }


def beautify_request(crop_path: Path) -> dict:
    return {
        "model": BEAUTIFY_MODEL,
        "contents": [
            {
                "role": "user",
                "parts": [
                    {"text": "Studio plate of this exact garment. Do not change the print or the hardware."},
                    {"inline_data": {"mime_type": "image/png", "path": str(crop_path)}},
                ],
            }
        ],
    }


def iter_photos(folder: Path) -> list[Path]:
    names = []
    for path in sorted(folder.iterdir()):
        if path.suffix.lower() in {".jpg", ".jpeg", ".png", ".webp"} and not path.name.startswith("."):
            names.append(path)
    return names


def main() -> int:
    parser = argparse.ArgumentParser(description="Run the wardrobe pipeline on a folder of photos.")
    parser.add_argument("folder", type=Path, help="Folder of photos. Fixtures are fine.")
    parser.add_argument("--beautify", action="store_true", help="Enable studio frames. Never on by default.")
    parser.add_argument("--out", type=Path, default=Path("pipeline/out"))
    args = parser.parse_args()
    folder = args.folder
    if not folder.is_dir():
        print(f"not a folder: {folder}", file=sys.stderr)
        return 1

    photos = iter_photos(folder)
    if not photos:
        print("no photos", file=sys.stderr)
        return 1

    out = args.out
    out.mkdir(parents=True, exist_ok=True)
    (out / "tag-schema.json").write_text(json.dumps(TAG_SCHEMA, indent=2), encoding="utf-8")

    device = DeviceCutoutAdapter()
    sam = FalSam3Adapter()
    live_key = bool(os.environ.get("GEMINI_API_KEY"))
    items_found = 0
    first_calls = 0
    second_calls = 0
    beautify_run = 0
    beautify_skipped = 0
    sam_calls = 0
    empty_masks = 0
    records = []

    for photo in photos:
        resized = resize_long_edge(Image.open(photo))
        crop, meta = local_luminance_cutout(resized)
        engine = meta["engine"]
        if crop is None:
            empty_masks += 1
            # SAM only if the mask is empty. Still not called: paid APIs stay off.
            if sam.available():
                sam_calls += 0
            engine = "mask-empty"
            crop = resized.convert("RGBA")
        photo_dir = out / photo.stem
        photo_dir.mkdir(parents=True, exist_ok=True)
        original_path = photo_dir / "crop.png"
        crop.save(original_path)
        color = dominant_color(crop)
        first = stub_tag(crop, color_category(color))
        first_calls += 1
        geometric = geometry_category(crop)
        agreed = first["category"] == geometric
        final = first
        if not agreed:
            final = stub_tag(crop, geometric)
            second_calls += 1
        # The request is built so the call shape stays in the repo. It is not sent.
        _request = flash_lite_request(original_path)
        beautified = False
        beautify_path = None
        if args.beautify:
            _beauty = beautify_request(original_path)
            beautify_skipped += 1
            beautify_path = str(original_path)
        else:
            beautify_skipped += 1
        items_found += 1
        record = {
            "photo": photo.name,
            "engine": engine,
            "device_available": device.available(),
            "mask_empty": crop is None or meta.get("empty", False),
            "first": first,
            "geometry": geometric,
            "second_call": not agreed,
            "item": final,
            "crop": str(original_path),
            "beautified": beautified,
            "beautify_kept_original": True,
            "request_built": _request["model"],
        }
        if beautify_path:
            record["beautify_output"] = beautify_path
        (photo_dir / "item.json").write_text(json.dumps(record, indent=2), encoding="utf-8")
        records.append(record)
        print(
            f"{photo.name}: {final['category']} {final['colors'][0]} "
            f"{'second-call' if not agreed else 'agree'} engine={engine}"
        )

    if live_key:
        live_line = "Live tags: skipped (paid call not made)"
    else:
        live_line = "Live tags: skipped (no GEMINI_API_KEY)"
    if args.beautify:
        beautify_line = (
            f"Beautify run: {beautify_run}. Beautify skipped: {beautify_skipped} "
            "(flag on, no live image call, original crops kept for revert)."
        )
    else:
        beautify_line = (
            f"Beautify run: {beautify_run}. Beautify skipped: {beautify_skipped} "
            "(flag off, originals kept)."
        )
    categories = Counter(record["item"]["category"] for record in records)
    summary = [
        "# Pipeline spike",
        "",
        "Synthetic clothing flats, plus one extra full-body photo of a different person (`body-other.jpg`) used only as a cutout fixture. She is not the sample avatar.",
        "",
        "The sample avatar in the app is a local cutout of the frontal photo (avatar-1): long dark auburn hair, fair warm skin, slip dress, both feet and hands in frame. No generative face. A second photo of the same person walking, in sunglasses, was used only to check that the figure stays full-length and slim. That walking frame is not shown and is not a rotation angle.",
        "",
        f"Photos: {len(photos)}",
        f"Items found: {items_found}",
        f"First tag calls: {first_calls}",
        f"Second tag calls: {second_calls}",
        live_line,
        beautify_line,
        f"Cutout: local luminance fallback. Device Vision / ML Kit available: {str(device.available()).lower()}.",
        f"Empty masks: {empty_masks}. SAM 3 calls: {sam_calls} (only when a mask is empty; not called here).",
        "Categories: " + ", ".join(f"{name} {count}" for name, count in sorted(categories.items())),
        "",
        "Tag call shape: `pipeline/out/tag-schema.json` (Gemini Flash-Lite JSON schema). Model id "
        f"`{TAG_MODEL}`. Beautify model id `{BEAUTIFY_MODEL}`, explicit flag only.",
        "",
    ]
    text = "\n".join(summary)
    results_path = Path(__file__).with_name("RESULTS.md")
    results_path.write_text(text, encoding="utf-8")
    print()
    print(text)
    print(f"wrote {results_path}")
    return 0 if items_found else 1


if __name__ == "__main__":
    raise SystemExit(main())
