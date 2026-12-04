"""
Builds the app for this server and pushes both to a Hugging Face Space.

    python3 space/deploy.py                    # <your user>/wardrobe, private
    python3 space/deploy.py --space me/closet
    python3 space/deploy.py --no-seed          # leave app/public/seed out
    python3 space/deploy.py --gpu              # also push space-gpu/ to <you>/wardrobe-gpu (ZeroGPU)

Needs a write token: HF_TOKEN, or a credential the network adds for
huggingface.co. The Space is created private; it stays private whenever the
seed (cutouts from personal photos) is included.
"""

import argparse
import os
import shutil
import subprocess
import sys
import tempfile

from huggingface_hub import HfApi

HERE = os.path.dirname(os.path.abspath(__file__))
APP = os.path.join(os.path.dirname(HERE), "app")
SERVER_FILES = ["server.py", "fetch_models.py", "requirements.txt", "Dockerfile", "README.md"]
GPU_DIR = os.path.join(os.path.dirname(HERE), "space-gpu")
GPU_FILES = ["app.py", "requirements.txt", "README.md"]


def deploy_gpu(api: HfApi, space: str) -> None:
    """The generative Space: Gradio on ZeroGPU (Qwen-Image-Edit-2511 by default; see space-gpu/app.py)."""
    # Private: the wardrobe server calls it with its HF_TOKEN secret, which also bills the owner's ZeroGPU quota.
    api.create_repo(space, repo_type="space", space_sdk="gradio", space_hardware="zero-a10g", private=True, exist_ok=True)
    with tempfile.TemporaryDirectory() as stage:
        for name in GPU_FILES:
            shutil.copy(os.path.join(GPU_DIR, name), stage)
        api.upload_folder(repo_id=space, repo_type="space", folder_path=stage, commit_message="Deploy the generative steps")
    print(f"Pushed. https://huggingface.co/spaces/{space}")


def build() -> str:
    env = dict(os.environ, EXPO_PUBLIC_CUTOUT_URL="./api/matte")
    env.pop("EXPO_PUBLIC_EXPOSE_STORE", None)
    env.pop("MODEL_SUFFIX", None)
    subprocess.run(["node", "scripts/build-web.mjs"], cwd=APP, env=env, check=True)
    return os.path.join(APP, "dist")


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--space", help="owner/name; default <you>/wardrobe")
    parser.add_argument("--no-seed", action="store_true", help="do not ship app/public/seed")
    parser.add_argument("--no-build", action="store_true", help="reuse app/dist as it is")
    parser.add_argument("--gpu", action="store_true", help="also deploy space-gpu/ as <owner>/wardrobe-gpu")
    parser.add_argument("--gpu-only", action="store_true", help="deploy only space-gpu/")
    args = parser.parse_args()

    api = HfApi(token=os.environ.get("HF_TOKEN") or "hf_set_by_proxy")
    space = args.space or f"{api.whoami()['name']}/wardrobe"
    if args.gpu or args.gpu_only:
        deploy_gpu(api, f"{space}-gpu")
        if args.gpu_only:
            return
    dist = os.path.join(APP, "dist") if args.no_build else build()

    with tempfile.TemporaryDirectory() as stage:
        for name in SERVER_FILES:
            shutil.copy(os.path.join(HERE, name), stage)
        # Models and the WebAssembly runtime are fetched by the Dockerfile.
        skip = {"models", "ort"} | ({"seed"} if args.no_seed else set())
        shutil.copytree(dist, os.path.join(stage, "static"), ignore=lambda d, names: [n for n in names if d == dist and n in skip])
        seeded = os.path.isdir(os.path.join(stage, "static", "seed"))

        api.create_repo(space, repo_type="space", space_sdk="docker", private=True, exist_ok=True)
        if seeded and not api.space_info(space).private:
            sys.exit(f"{space} is public; refusing to upload the seed. Make it private or pass --no-seed.")
        api.upload_folder(
            repo_id=space,
            repo_type="space",
            folder_path=stage,
            commit_message="Deploy the app and the cutout server",
            delete_patterns=["static/**"],
        )
    host = space.replace("/", "-").replace("_", "-").lower()
    print(f"Pushed. Build log: https://huggingface.co/spaces/{space}  App: https://{host}.hf.space")


if __name__ == "__main__":
    main()
