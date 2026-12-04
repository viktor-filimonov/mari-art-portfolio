FROM python:3.11-slim

RUN apt-get update && apt-get install -y --no-install-recommends curl ca-certificates \
    && rm -rf /var/lib/apt/lists/*
RUN useradd -m -u 1000 user
WORKDIR /home/user/app

COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY --chown=user . .

# Models and the browser's WebAssembly runtime are fetched here, not stored in the repo.
RUN python fetch_models.py \
    && mkdir -p static/ort \
    && curl -fsSL https://registry.npmjs.org/onnxruntime-web/-/onnxruntime-web-1.22.0.tgz | tar -xz -C /tmp \
    && cp /tmp/package/dist/ort.wasm.min.js /tmp/package/dist/ort-wasm-simd-threaded.mjs /tmp/package/dist/ort-wasm-simd-threaded.wasm static/ort/ \
    && rm -rf /tmp/package && chown -R user:user /home/user/app

USER user
ENV HOME=/home/user
EXPOSE 7860
CMD ["uvicorn", "server:app", "--host", "0.0.0.0", "--port", "7860"]
