#!/usr/bin/env node
/**
 * Web build that can be opened from any folder or static host.
 *
 *   node scripts/build-web.mjs            -> dist/
 *   MODEL_SUFFIX=.wasm node scripts/...   -> same, model files renamed for
 *                                            hosts that only serve known types
 *
 * 1. Copies the onnxruntime-web WASM runtime into public/ort.
 * 2. Downloads the two open models into public/models (once).
 * 3. Runs `expo export --platform web`.
 * 4. Makes every path in the export relative and moves `_expo` to `expo`
 *    (some hosts reserve names that start with an underscore).
 */
import { execFileSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const app = join(dirname(fileURLToPath(import.meta.url)), "..");
const suffix = process.env.MODEL_SUFFIX || ".onnx";

const models = [
  {
    name: "seg-clothes",
    // SegFormer-B2 fine-tuned on ATR for clothes parsing, 8-bit quantized (MIT).
    url: "https://huggingface.co/Xenova/segformer_b2_clothes/resolve/main/onnx/model_quantized.onnx",
  },
  {
    name: "matte",
    // MODNet portrait matting (Apache-2.0).
    url: "https://huggingface.co/Xenova/modnet/resolve/main/onnx/model.onnx",
  },
];

const ortDir = join(app, "public", "ort");
mkdirSync(ortDir, { recursive: true });
for (const file of ["ort.wasm.min.js", "ort-wasm-simd-threaded.mjs", "ort-wasm-simd-threaded.wasm"]) {
  copyFileSync(join(app, "node_modules", "onnxruntime-web", "dist", file), join(ortDir, file));
}

const modelDir = join(app, "public", "models");
mkdirSync(modelDir, { recursive: true });
for (const model of models) {
  const target = join(modelDir, `${model.name}.onnx`);
  if (existsSync(target) && statSync(target).size > 1_000_000) continue;
  console.log(`Downloading ${model.name} …`);
  execFileSync("curl", ["-fL", "--retry", "3", "-o", target, model.url], { stdio: "inherit" });
}

rmSync(join(app, "dist"), { recursive: true, force: true });
execFileSync("npx", ["expo", "export", "--platform", "web"], {
  cwd: app,
  stdio: "inherit",
  env: { ...process.env, EXPO_PUBLIC_MODEL_SUFFIX: suffix },
});

const dist = join(app, "dist");
renameSync(join(dist, "_expo"), join(dist, "expo"));
rmSync(join(dist, "metadata.json"), { force: true });

const index = join(dist, "index.html");
writeFileSync(index, readFileSync(index, "utf8").replaceAll('"/_expo/', '"./expo/').replaceAll('"/favicon', '"./favicon'));

const bundles = join(dist, "expo", "static", "js", "web");
for (const file of readdirSync(bundles)) {
  if (!file.endsWith(".js")) continue;
  const path = join(bundles, file);
  writeFileSync(path, readFileSync(path, "utf8").replaceAll('"/assets/', '"./assets/'));
}

if (suffix !== ".onnx") {
  for (const model of models) {
    renameSync(join(dist, "models", `${model.name}.onnx`), join(dist, "models", `${model.name}${suffix}`));
  }
}

console.log(`\nBuilt ${dist}. Serve it with any static server, e.g. npx serve dist`);
