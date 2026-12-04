---
title: Wardrobe
emoji: 👗
colorFrom: gray
colorTo: gray
sdk: docker
app_port: 7860
pinned: false
---

# Wardrobe

The web build of the Wardrobe app, plus a cutout service.

- `/` the app. Clothes are parsed in the browser (SegFormer-B2 clothes, WASM).
- `POST /api/matte` the person cutout, BiRefNet-lite on the server's CPU (about 10 s a photo on the free tier). Send an image as the body; the reply is a greyscale PNG matte of the same size.
- `GET /api/health`

Source and build steps: the `space/` folder of the app's repository (`deploy.py`).
