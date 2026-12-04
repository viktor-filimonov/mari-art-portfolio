"""Downloads the models at image build time, so the Space repository holds no large files."""

import os
import shutil

from huggingface_hub import hf_hub_download

HERE = os.path.dirname(os.path.abspath(__file__))


def put(repo: str, name: str, target: str) -> None:
    os.makedirs(os.path.dirname(target), exist_ok=True)
    shutil.copyfile(hf_hub_download(repo, name), target)
    print(f"{repo}/{name} -> {target} ({os.path.getsize(target) // 1_000_000} MB)", flush=True)


# Server side: the person cutter.
put("onnx-community/BiRefNet_lite-ONNX", "onnx/model.onnx", os.path.join(HERE, "models", "birefnet_lite.onnx"))
# Browser side: the clothes parser, plus MODNet as a fallback cutter if the server is busy.
put("Xenova/segformer_b2_clothes", "onnx/model_quantized.onnx", os.path.join(HERE, "static", "models", "seg-clothes.onnx"))
put("Xenova/modnet", "onnx/model.onnx", os.path.join(HERE, "static", "models", "matte.onnx"))
