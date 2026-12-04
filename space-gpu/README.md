---
title: Wardrobe GPU
emoji: 🧵
colorFrom: gray
colorTo: gray
sdk: gradio
sdk_version: 6.32.0
python_version: "3.12"
app_file: app.py
pinned: false
license: apache-2.0
---

Generative steps for the Wardrobe app on ZeroGPU.

- Default backend: Qwen-Image-Edit-2511 (Apache-2.0) with the Lightning 8-step LoRA and prithivMLmods/QIE-2511-Extract-Outfit.
- `BACKEND=klein`: FLUX.2-klein-base-9B (FLUX non-commercial licence, gated) with fal.ai's virtual try-off and try-on LoRAs. Needs the licence accepted and an `HF_TOKEN` secret.

API: `/tryoff(image, garment, seed)`, `/tryon(person, top, bottom, top_name, bottom_name, seed)`.
