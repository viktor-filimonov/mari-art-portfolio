import type { Box, Category, ColorName, Parsed, ParsedGarment, Region, Slots } from "./types";

/**
 * On-device vision for the web build. Two open models run in the browser
 * through onnxruntime-web (WASM, single thread), nothing leaves the page:
 *
 *  - SegFormer-B2 clothes (Xenova/segformer_b2_clothes, quantized): labels
 *    every pixel as upper-clothes / skirt / pants / dress / shoes / bag / …
 *  - MODNet (Xenova/modnet): a soft matte of the person, for clean edges.
 *
 * The matte finds the person, the parser splits the outfit into pieces, and
 * each piece is cut with (class mask × matte). Files are served from
 * ./models and ./ort next to the page; see scripts/build-web.mjs.
 */

type Ort = {
  env: { wasm: { numThreads: number; wasmPaths: string } };
  InferenceSession: {
    create(model: ArrayBuffer, options: { executionProviders: string[] }): Promise<Session>;
  };
  Tensor: new (type: "float32", data: Float32Array, dims: number[]) => OrtTensor;
};
type OrtTensor = { data: Float32Array; dims: number[] };
type Session = {
  inputNames: string[];
  outputNames: string[];
  run(feeds: Record<string, OrtTensor>): Promise<Record<string, OrtTensor>>;
};

export type Progress = (message: string) => void;

const SUFFIX = process.env.EXPO_PUBLIC_MODEL_SUFFIX || ".onnx";
/**
 * Optional cutout service (see space/server.py): BiRefNet-lite on a server,
 * cleaner than MODNet but too big for WebAssembly. Relative URLs resolve
 * against the page. Without it, or when it fails, MODNet runs in the browser.
 */
const CUTOUT_URL = process.env.EXPO_PUBLIC_CUTOUT_URL || "";
const SERVER_MAX = 1024;
const MODELS = {
  seg: { file: `seg-clothes${SUFFIX}`, bytes: 28_837_959, label: "outfit model" },
  matte: { file: `matte${SUFFIX}`, bytes: 25_888_640, label: "cutout model" },
} as const;

// SegFormer clothes label ids.
const BG = 0;
const UPPER = 4;
const SKIRT = 5;
const PANTS = 6;
const DRESS = 7;
const SHOE_L = 9;
const SHOE_R = 10;
const BAG = 16;
const CLASSES = 18;

const WORK_MAX = 960;

let ortPromise: Promise<Ort> | null = null;
const sessions: Partial<Record<keyof typeof MODELS, Promise<Session>>> = {};

export function visionAvailable(): boolean {
  return typeof document !== "undefined" && typeof WebAssembly !== "undefined";
}

function base(path: string): string {
  return new URL(path, document.baseURI).href;
}

function loadOrt(): Promise<Ort> {
  if (!ortPromise) {
    ortPromise = new Promise<Ort>((resolve, reject) => {
      const script = document.createElement("script");
      script.src = base("./ort/ort.wasm.min.js");
      script.onload = () => {
        const ort = (globalThis as unknown as { ort?: Ort }).ort;
        if (!ort) return reject(new Error("ort"));
        ort.env.wasm.numThreads = 1;
        ort.env.wasm.wasmPaths = base("./ort/");
        resolve(ort);
      };
      script.onerror = () => reject(new Error("ort script"));
      document.head.appendChild(script);
    });
    ortPromise.catch(() => {
      ortPromise = null;
    });
  }
  return ortPromise;
}

async function fetchBytes(url: string, expected: number, tick: (ratio: number) => void): Promise<ArrayBuffer> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`model ${response.status}`);
  const total = Number(response.headers.get("content-length")) || expected;
  if (!response.body) return response.arrayBuffer();
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let got = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    got += value.length;
    tick(Math.min(1, got / total));
  }
  const out = new Uint8Array(got);
  let at = 0;
  for (const chunk of chunks) {
    out.set(chunk, at);
    at += chunk.length;
  }
  return out.buffer;
}

function session(name: keyof typeof MODELS, progress?: Progress): Promise<Session> {
  let pending = sessions[name];
  if (!pending) {
    const model = MODELS[name];
    pending = (async () => {
      const ort = await loadOrt();
      const bytes = await fetchBytes(base(`./models/${model.file}`), model.bytes, (ratio) =>
        progress?.(`Loading ${model.label} ${Math.round(ratio * 100)}%`),
      );
      progress?.(`Starting ${model.label}`);
      return ort.InferenceSession.create(bytes, { executionProviders: ["wasm"] });
    })();
    sessions[name] = pending;
    pending.catch(() => {
      delete sessions[name];
    });
  }
  return pending;
}

function canvasOf(width: number, height: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(width));
  canvas.height = Math.max(1, Math.round(height));
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("canvas");
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  return [canvas, ctx];
}

function loadImage(uri: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("image"));
    image.src = uri;
  });
}

/** Draws a source region scaled to w×h and returns it as a normalized CHW tensor. */
function tensorFrom(
  source: CanvasImageSource,
  region: Box,
  width: number,
  height: number,
  mean: number[],
  std: number[],
): Float32Array {
  const [, ctx] = canvasOf(width, height);
  ctx.drawImage(source, region.x, region.y, region.w, region.h, 0, 0, width, height);
  const pixels = ctx.getImageData(0, 0, width, height).data;
  const plane = width * height;
  const out = new Float32Array(plane * 3);
  for (let i = 0; i < plane; i += 1) {
    out[i] = (pixels[i * 4] / 255 - mean[0]) / std[0];
    out[plane + i] = (pixels[i * 4 + 1] / 255 - mean[1]) / std[1];
    out[plane * 2 + i] = (pixels[i * 4 + 2] / 255 - mean[2]) / std[2];
  }
  return out;
}

/** Bilinear resize of a single-channel 0..1 map, through a canvas. */
function resizeMap(data: Float32Array, width: number, height: number, outW: number, outH: number): Float32Array {
  const [small, sctx] = canvasOf(width, height);
  const image = sctx.createImageData(width, height);
  for (let i = 0; i < width * height; i += 1) {
    const value = Math.max(0, Math.min(255, Math.round(data[i] * 255)));
    image.data[i * 4] = value;
    image.data[i * 4 + 1] = value;
    image.data[i * 4 + 2] = value;
    image.data[i * 4 + 3] = 255;
  }
  sctx.putImageData(image, 0, 0);
  const [, ctx] = canvasOf(outW, outH);
  ctx.drawImage(small, 0, 0, outW, outH);
  const pixels = ctx.getImageData(0, 0, outW, outH).data;
  const out = new Float32Array(outW * outH);
  for (let i = 0; i < out.length; i += 1) out[i] = pixels[i * 4] / 255;
  return out;
}

/** The person matte from the cutout service, or null if it is not set up or fails. */
async function serverMatte(source: CanvasImageSource, region: Box, outW: number, outH: number): Promise<Float32Array | null> {
  if (!CUTOUT_URL) return null;
  try {
    const k = Math.min(1, SERVER_MAX / Math.max(region.w, region.h));
    const [canvas, ctx] = canvasOf(region.w * k, region.h * k);
    ctx.drawImage(source, region.x, region.y, region.w, region.h, 0, 0, canvas.width, canvas.height);
    const body = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.92));
    if (!body) return null;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 90_000);
    const response = await fetch(base(CUTOUT_URL), {
      method: "POST",
      body,
      headers: { "Content-Type": "image/jpeg" },
      signal: controller.signal,
    }).finally(() => clearTimeout(timer));
    if (!response.ok) return null;
    const bitmap = await createImageBitmap(await response.blob());
    const [, out] = canvasOf(outW, outH);
    out.drawImage(bitmap, 0, 0, outW, outH);
    const pixels = out.getImageData(0, 0, outW, outH).data;
    const matte = new Float32Array(outW * outH);
    for (let i = 0; i < matte.length; i += 1) matte[i] = pixels[i * 4] / 255;
    return matte;
  } catch {
    return null;
  }
}

async function matteOf(
  source: CanvasImageSource,
  region: Box,
  outW: number,
  outH: number,
  progress?: Progress,
): Promise<Float32Array> {
  const remote = await serverMatte(source, region, outW, outH);
  if (remote) return remote;
  const ort = await loadOrt();
  const model = await session("matte", progress);
  const short = Math.min(region.w, region.h);
  const long = Math.max(region.w, region.h);
  const scale = Math.min(512 / short, 1024 / long);
  const width = Math.max(64, Math.round((region.w * scale) / 32) * 32);
  const height = Math.max(64, Math.round((region.h * scale) / 32) * 32);
  const input = tensorFrom(source, region, width, height, [0.5, 0.5, 0.5], [0.5, 0.5, 0.5]);
  const result = await model.run({ [model.inputNames[0]]: new ort.Tensor("float32", input, [1, 3, height, width]) });
  return resizeMap(result[model.outputNames[0]].data, width, height, outW, outH);
}

async function logitsOf(source: CanvasImageSource, region: Box): Promise<Logits> {
  const ort = await loadOrt();
  const model = await session("seg");
  const input = tensorFrom(source, region, 512, 512, [0.485, 0.456, 0.406], [0.229, 0.224, 0.225]);
  const result = await model.run({ [model.inputNames[0]]: new ort.Tensor("float32", input, [1, 3, 512, 512]) });
  const out = result[model.outputNames[0]];
  return { data: new Float32Array(out.data), h: out.dims[2], w: out.dims[3] };
}

function boxBlur(data: Float32Array, width: number, height: number, radius: number): Float32Array {
  const r = Math.max(1, Math.round(radius));
  const tmp = new Float32Array(data.length);
  const out = new Float32Array(data.length);
  const span = r * 2 + 1;
  for (let y = 0; y < height; y += 1) {
    let sum = 0;
    const row = y * width;
    for (let x = -r; x <= r; x += 1) sum += data[row + Math.min(width - 1, Math.max(0, x))];
    for (let x = 0; x < width; x += 1) {
      tmp[row + x] = sum / span;
      sum += data[row + Math.min(width - 1, x + r + 1)] - data[row + Math.max(0, x - r)];
    }
  }
  for (let x = 0; x < width; x += 1) {
    let sum = 0;
    for (let y = -r; y <= r; y += 1) sum += tmp[Math.min(height - 1, Math.max(0, y)) * width + x];
    for (let y = 0; y < height; y += 1) {
      out[y * width + x] = sum / span;
      sum += tmp[Math.min(height - 1, y + r + 1) * width + x] - tmp[Math.max(0, y - r) * width + x];
    }
  }
  return out;
}

function boundsOf(width: number, height: number, test: (index: number) => boolean): (Box & { count: number }) | null {
  let x0 = width;
  let y0 = height;
  let x1 = -1;
  let y1 = -1;
  let count = 0;
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      if (!test(y * width + x)) continue;
      count += 1;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
    }
  }
  if (x1 < 0) return null;
  return { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1, count };
}

const swatches: [ColorName, number, number, number][] = [
  ["black", 24, 24, 26],
  ["white", 240, 240, 236],
  ["grey", 128, 128, 130],
  ["navy", 34, 44, 84],
  ["blue", 96, 146, 210],
  ["oxblood", 96, 28, 40],
  ["red", 200, 44, 44],
  ["cream", 232, 218, 190],
  ["beige", 198, 166, 126],
  ["brown", 112, 78, 54],
  ["green", 64, 120, 74],
  ["pink", 228, 150, 178],
];

function nameColor(r: number, g: number, b: number): ColorName {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  if (max < 58) return "black";
  if (max - min < 18) return max > 205 ? "white" : max < 80 ? "black" : "grey";
  let best: ColorName = "grey";
  let distance = Infinity;
  for (const [name, sr, sg, sb] of swatches) {
    const d = (r - sr) ** 2 * 0.9 + (g - sg) ** 2 * 1.2 + (b - sb) ** 2;
    if (d < distance) {
      distance = d;
      best = name;
    }
  }
  return best;
}

type Kind = ParsedGarment["kind"];
const groups: { kind: Kind; category: Category; ids: number[]; min: number }[] = [
  { kind: "top", category: "top", ids: [UPPER], min: 0.03 },
  { kind: "skirt", category: "bottom", ids: [SKIRT], min: 0.03 },
  { kind: "pants", category: "bottom", ids: [PANTS], min: 0.03 },
  { kind: "dress", category: "dress", ids: [DRESS], min: 0.03 },
  { kind: "shoes", category: "shoes", ids: [SHOE_L, SHOE_R], min: 0.005 },
  { kind: "bag", category: "bag", ids: [BAG], min: 0.005 },
];

function relative(box: Box | null, frame: Box): Box | undefined {
  if (!box) return undefined;
  return {
    x: (box.x - frame.x) / frame.w,
    y: (box.y - frame.y) / frame.h,
    w: box.w / frame.w,
    h: box.h / frame.h,
  };
}

const scratch = new Float32Array(CLASSES);

type Logits = { data: Float32Array; w: number; h: number };

/** Bounding box, in image px, of the largest labelled region in a full-frame parse. */
function personBox(map: Logits, W: number, H: number): Box | null {
  const plane = map.w * map.h;
  const on = new Uint8Array(plane);
  for (let i = 0; i < plane; i += 1) {
    let best = 0;
    for (let n = 1; n < CLASSES; n += 1) if (map.data[n * plane + i] > map.data[best * plane + i]) best = n;
    on[i] = best === BG ? 0 : 1;
  }
  const seen = new Uint8Array(plane);
  const stack = new Int32Array(plane);
  let winner: { x0: number; y0: number; x1: number; y1: number; count: number } | null = null;
  for (let start = 0; start < plane; start += 1) {
    if (!on[start] || seen[start]) continue;
    let size = 0;
    let top = 0;
    stack[top++] = start;
    seen[start] = 1;
    const region = { x0: map.w, y0: map.h, x1: 0, y1: 0, count: 0 };
    while (top > 0) {
      const i = stack[--top];
      const x = i % map.w;
      const y = (i - x) / map.w;
      size += 1;
      if (x < region.x0) region.x0 = x;
      if (x > region.x1) region.x1 = x;
      if (y < region.y0) region.y0 = y;
      if (y > region.y1) region.y1 = y;
      if (x > 0 && on[i - 1] && !seen[i - 1]) (seen[i - 1] = 1), (stack[top++] = i - 1);
      if (x < map.w - 1 && on[i + 1] && !seen[i + 1]) (seen[i + 1] = 1), (stack[top++] = i + 1);
      if (y > 0 && on[i - map.w] && !seen[i - map.w]) (seen[i - map.w] = 1), (stack[top++] = i - map.w);
      if (y < map.h - 1 && on[i + map.w] && !seen[i + map.w]) (seen[i + map.w] = 1), (stack[top++] = i + map.w);
    }
    region.count = size;
    if (!winner || size > winner.count) winner = region;
  }
  if (!winner || winner.count < plane * 0.004) return null;
  const sx = W / map.w;
  const sy = H / map.h;
  return {
    x: winner.x0 * sx,
    y: winner.y0 * sy,
    w: (winner.x1 - winner.x0 + 1) * sx,
    h: (winner.y1 - winner.y0 + 1) * sy,
  };
}

/**
 * Finds the person in a photo, cuts them out, and splits what they wear into
 * separate pieces. Returns null when no outfit is found.
 */
export async function analyze(uri: string, progress?: Progress): Promise<Parsed | null> {
  if (!visionAvailable()) return null;
  // With a cutout service only the clothes parser loads here; MODNet loads if the service fails.
  await Promise.all(CUTOUT_URL ? [session("seg", progress)] : [session("matte", progress), session("seg", progress)]);
  const image = await loadImage(uri);
  const W = image.naturalWidth;
  const H = image.naturalHeight;
  if (!W || !H) return null;
  const full: Box = { x: 0, y: 0, w: W, h: H };

  // 1. Parse the whole frame once: where is the person (largest labelled region).
  progress?.("Finding the person");
  const wide = await logitsOf(image, full);
  const person = personBox(wide, W, H);
  if (!person) return null;

  // 2. Parse again on a square crop with some background around the person,
  //    and average the two readings. Either framing alone misreads some
  //    outfits (a skirt as a dress, a dress as a top); together they hold.
  progress?.("Reading the outfit");
  const side = Math.max(person.w, person.h) * 1.6;
  const cx = person.x + person.w / 2;
  const cy = person.y + person.h / 2;
  const sx0 = Math.max(0, cx - side / 2);
  const sy0 = Math.max(0, cy - side / 2);
  const context: Box = { x: sx0, y: sy0, w: Math.min(W, cx + side / 2) - sx0, h: Math.min(H, cy + side / 2) - sy0 };
  const close = await logitsOf(image, context);

  // 3. Work canvas: a tight crop of the person at up to WORK_MAX px.
  const padX = person.w * 0.1;
  const padY = person.h * 0.05;
  const tx0 = Math.max(0, person.x - padX);
  const ty0 = Math.max(0, person.y - padY);
  const tight: Box = {
    x: tx0,
    y: ty0,
    w: Math.min(W, person.x + person.w + padX) - tx0,
    h: Math.min(H, person.y + person.h + padY) - ty0,
  };
  const k = Math.min(1, WORK_MAX / Math.max(tight.w, tight.h));
  const cw = Math.max(1, Math.round(tight.w * k));
  const ch = Math.max(1, Math.round(tight.h * k));
  const [, wctx] = canvasOf(cw, ch);
  wctx.drawImage(image, tight.x, tight.y, tight.w, tight.h, 0, 0, cw, ch);
  const rgba = wctx.getImageData(0, 0, cw, ch);

  progress?.(CUTOUT_URL ? "Cutting out on the server" : "Cutting out the pieces");
  const matte = await matteOf(image, tight, cw, ch, progress);

  // 4. Both readings, resampled to the work canvas: label and foreground probability per pixel.
  const labels = new Uint8Array(cw * ch);
  const fg = new Float32Array(cw * ch);
  const probs = new Float32Array(CLASSES);
  const views = [
    { map: wide, region: full },
    { map: close, region: context },
  ];
  for (let y = 0; y < ch; y += 1) {
    const sy = tight.y + (y + 0.5) / k;
    for (let x = 0; x < cw; x += 1) {
      const sx = tight.x + (x + 0.5) / k;
      probs.fill(0);
      for (const { map, region } of views) {
        const plane = map.w * map.h;
        const u = Math.max(0, Math.min(map.w - 1, ((sx - region.x) / region.w) * map.w - 0.5));
        const v = Math.max(0, Math.min(map.h - 1, ((sy - region.y) / region.h) * map.h - 0.5));
        const x0 = Math.floor(u);
        const y0 = Math.floor(v);
        const x1 = Math.min(map.w - 1, x0 + 1);
        const y1 = Math.min(map.h - 1, y0 + 1);
        const fx = u - x0;
        const fy = v - y0;
        const a = y0 * map.w + x0;
        const b = y0 * map.w + x1;
        const c = y1 * map.w + x0;
        const d = y1 * map.w + x1;
        const wa = (1 - fx) * (1 - fy);
        const wb = fx * (1 - fy);
        const wc = (1 - fx) * fy;
        const wd = fx * fy;
        let top = -Infinity;
        for (let n = 0; n < CLASSES; n += 1) {
          const o = n * plane;
          const value = map.data[o + a] * wa + map.data[o + b] * wb + map.data[o + c] * wc + map.data[o + d] * wd;
          scratch[n] = value;
          if (value > top) top = value;
        }
        let sum = 0;
        for (let n = 0; n < CLASSES; n += 1) {
          scratch[n] = Math.exp(scratch[n] - top);
          sum += scratch[n];
        }
        for (let n = 0; n < CLASSES; n += 1) probs[n] += scratch[n] / sum / views.length;
      }
      let best = 0;
      for (let n = 1; n < CLASSES; n += 1) if (probs[n] > probs[best]) best = n;
      const index = y * cw + x;
      labels[index] = best;
      fg[index] = 1 - probs[BG];
    }
  }

  const count = (ids: number[]) => {
    let total = 0;
    for (let i = 0; i < labels.length; i += 1) if (ids.includes(labels[i])) total += 1;
    return total;
  };
  const body = count([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17]);
  if (body < cw * ch * 0.02) return null;

  // 5. A dress read partly as top or skirt (or the reverse): the larger reading wins.
  const dress = count([DRESS]);
  const upper = count([UPPER]);
  const skirt = count([SKIRT]);
  if (dress && (upper || skirt)) {
    const all = dress + upper + skirt;
    if (dress > all * 0.55) {
      for (let i = 0; i < labels.length; i += 1) if (labels[i] === UPPER || labels[i] === SKIRT) labels[i] = DRESS;
    } else if (dress < all * 0.3) {
      const meanY = (id: number) => {
        let total = 0;
        let n = 0;
        for (let i = 0; i < labels.length; i += 1) {
          if (labels[i] === id) {
            total += Math.floor(i / cw);
            n += 1;
          }
        }
        return n ? total / n : NaN;
      };
      const dy = meanY(DRESS);
      const uy = meanY(UPPER);
      const sy = meanY(SKIRT);
      const toUpper = Number.isNaN(sy) || (!Number.isNaN(uy) && Math.abs(dy - uy) < Math.abs(dy - sy));
      for (let i = 0; i < labels.length; i += 1) if (labels[i] === DRESS) labels[i] = toUpper ? UPPER : SKIRT;
    }
  }

  // 6. Person cutout: matte, gated by the parser so railings and passers-by drop out.
  const blurPx = Math.max(2, Math.round(cw / 160));
  const mask = new Float32Array(cw * ch);
  for (let i = 0; i < mask.length; i += 1) mask[i] = fg[i] > 0.35 ? 1 : 0;
  const gate = boxBlur(mask, cw, ch, blurPx * 2);
  // The matte is trained on people and tends to drop what they hold, so a
  // bag keeps the parser's own outline.
  const bagHard = new Float32Array(cw * ch);
  for (let i = 0; i < bagHard.length; i += 1) bagHard[i] = labels[i] === BAG ? 1 : 0;
  const bagSoft = boxBlur(bagHard, cw, ch, blurPx * 0.5);
  for (let i = 0; i < matte.length; i += 1) matte[i] = Math.max(matte[i], Math.min(1, bagSoft[i] * 1.15));
  const alpha = new Float32Array(cw * ch);
  for (let i = 0; i < alpha.length; i += 1) alpha[i] = Math.min(1, matte[i] * 1.08) * Math.min(1, gate[i] * 2.6);

  const frame = boundsOf(cw, ch, (i) => alpha[i] > 0.4);
  if (!frame) return null;

  // For try-on: the worn clothes toned down to a pale slip that keeps its folds.
  const worn = new Float32Array(cw * ch);
  let lumSum = 0;
  let lumN = 0;
  for (let i = 0; i < worn.length; i += 1) {
    if (labels[i] !== UPPER && labels[i] !== SKIRT && labels[i] !== PANTS && labels[i] !== DRESS) continue;
    worn[i] = 1;
    lumSum += rgba.data[i * 4] * 0.3 + rgba.data[i * 4 + 1] * 0.59 + rgba.data[i * 4 + 2] * 0.11;
    lumN += 1;
  }
  const wornSoft = boxBlur(worn, cw, ch, blurPx * 0.5);
  const lumMean = lumN ? lumSum / lumN : 128;

  const cut = (box: Box, a: Float32Array, slip = false): string => {
    const [out, octx] = canvasOf(box.w, box.h);
    const data = octx.createImageData(box.w, box.h);
    for (let y = 0; y < box.h; y += 1) {
      for (let x = 0; x < box.w; x += 1) {
        const from = (box.y + y) * cw + box.x + x;
        const to = (y * box.w + x) * 4;
        let r = rgba.data[from * 4];
        let g = rgba.data[from * 4 + 1];
        let b = rgba.data[from * 4 + 2];
        if (slip && wornSoft[from] > 0) {
          const l = r * 0.3 + g * 0.59 + b * 0.11;
          const shade = Math.max(0.82, Math.min(1.06, 0.94 + ((l - lumMean) / 255) * 0.5));
          const t = Math.min(1, wornSoft[from] * 1.2);
          r += (236 * shade - r) * t;
          g += (230 * shade - g) * t;
          b += (221 * shade - b) * t;
        }
        data.data[to] = r;
        data.data[to + 1] = g;
        data.data[to + 2] = b;
        data.data[to + 3] = Math.round(Math.max(0, Math.min(1, a[from])) * 255);
      }
    }
    octx.putImageData(data, 0, 0);
    return out.toDataURL("image/png");
  };

  // 7. One cutout per garment.
  const garments: ParsedGarment[] = [];
  for (const group of groups) {
    const hard = new Float32Array(cw * ch);
    let area = 0;
    for (let i = 0; i < hard.length; i += 1) {
      if (group.ids.includes(labels[i])) {
        hard[i] = 1;
        area += 1;
      }
    }
    if (area < body * group.min) continue;
    const soft = boxBlur(hard, cw, ch, blurPx * 0.5);
    const a = new Float32Array(cw * ch);
    for (let i = 0; i < a.length; i += 1) a[i] = Math.min(1, soft[i] * 1.15) * Math.min(1, matte[i] * 1.2);
    const box = boundsOf(cw, ch, (i) => a[i] > 0.3);
    if (!box) continue;

    // Colour from the brighter half of the piece, so shade does not read as the cloth.
    const lum: number[] = [];
    for (let i = 0; i < hard.length; i += 7) {
      if (hard[i] && matte[i] > 0.8) lum.push(rgba.data[i * 4] * 0.3 + rgba.data[i * 4 + 1] * 0.59 + rgba.data[i * 4 + 2] * 0.11);
    }
    lum.sort((p, q) => p - q);
    const median = lum[Math.floor(lum.length / 2)] ?? 0;
    let r = 0;
    let g = 0;
    let b = 0;
    let n = 0;
    for (let i = 0; i < hard.length; i += 7) {
      if (!hard[i] || matte[i] <= 0.8) continue;
      const l = rgba.data[i * 4] * 0.3 + rgba.data[i * 4 + 1] * 0.59 + rgba.data[i * 4 + 2] * 0.11;
      if (l < median) continue;
      r += rgba.data[i * 4];
      g += rgba.data[i * 4 + 1];
      b += rgba.data[i * 4 + 2];
      n += 1;
    }
    garments.push({
      kind: group.kind,
      category: group.category,
      uri: cut(box, a),
      color: n ? nameColor(r / n, g / n, b / n) : "black",
      fit: { w: box.w / frame.h, h: box.h / frame.h },
    });
  }
  if (!garments.length) return null;

  // 8. Where each kind of piece sits on this body, for try-on.
  const where = (ids: number[]) => {
    const box = boundsOf(cw, ch, (i) => ids.includes(labels[i]) && alpha[i] > 0.4);
    return box && box.count > body * 0.004 ? box : null;
  };
  const whole = where([UPPER, SKIRT, PANTS, DRESS]);
  const dressBox = where([DRESS]);
  const topBox = where([UPPER]) ?? (dressBox ? { ...dressBox, h: Math.round(dressBox.h * 0.42) } : null);
  const lowBox =
    where([SKIRT, PANTS]) ??
    (dressBox
      ? { ...dressBox, y: dressBox.y + Math.round(dressBox.h * 0.42), h: Math.round(dressBox.h * 0.58) }
      : null);
  const slots: Slots = {
    top: relative(topBox, frame),
    bottom: relative(lowBox, frame),
    dress: relative(whole, frame),
    shoes: relative(where([SHOE_L, SHOE_R]), frame),
    bag: relative(where([BAG]), frame),
  };

  return {
    person: { uri: cut(frame, alpha), baseUri: cut(frame, alpha, true), width: frame.w, height: frame.h },
    slots,
    garments,
  };
}

/** True when the page runs next to the server (BiRefNet, studio shots, try-on). */
export function serverAvailable(): boolean {
  return Boolean(CUTOUT_URL) && visionAvailable();
}

export type LookPiece = { uri: string; name: string };

/** How the server draws: the app's own illustrated look, or photographic. */
export type DrawStyle = "illustrated" | "photo";

type Turn = { uri: string; frames: number };

async function asDataUrl(uri: string, maxSide = 1024): Promise<string> {
  if (uri.startsWith("data:")) return uri;
  const image = await loadImage(uri);
  const k = Math.min(1, maxSide / Math.max(image.naturalWidth, image.naturalHeight));
  const [canvas, ctx] = canvasOf(image.naturalWidth * k, image.naturalHeight * k);
  // JPEG on white: a fraction of a PNG's bytes, and the server puts cutouts on white anyway.
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL("image/jpeg", 0.9);
}

async function readAsDataUrl(blob: Blob): Promise<string> {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error("read"));
    reader.readAsDataURL(blob);
  });
}

/**
 * The figure redrawn wearing up to three pieces (a top or dress first) by the
 * GPU Space, cut out on the server. Null when there is no server or it fails.
 */
export async function renderLook(
  personUri: string,
  pieces: LookPiece[],
  style: DrawStyle = "illustrated",
  keep = false,
): Promise<string | null> {
  if (!serverAvailable() || !pieces.length) return null;
  try {
    const body = JSON.stringify({
      person: await asDataUrl(personUri, 768),
      pieces: await Promise.all(pieces.slice(0, 3).map(async (piece) => ({ image: await asDataUrl(piece.uri, 640), name: piece.name }))),
      style,
      keep,
    });
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 300_000);
    const response = await fetch(base(CUTOUT_URL.replace(/matte$/, "tryon")), {
      method: "POST",
      body,
      headers: { "Content-Type": "application/json" },
      signal: controller.signal,
    }).finally(() => clearTimeout(timer));
    if (!response.ok) return null;
    return await readAsDataUrl(await response.blob());
  } catch {
    return null;
  }
}

/**
 * One garment redrawn as a studio shot, as if on an invisible mannequin: the
 * server sends the outfit photo to the GPU Space (FLUX.2-klein with a try-off
 * LoRA) and cuts the result from its white background. Null when there is no
 * server or it fails.
 */
export async function studioShot(
  photoUri: string,
  kind: string,
  color: string,
  style: DrawStyle = "illustrated",
  seed = 0,
): Promise<string | null> {
  if (!CUTOUT_URL) return null;
  try {
    const body = await jpegOf(photoUri);
    if (!body) return null;
    const url = new URL(base(CUTOUT_URL.replace(/matte$/, "studio")));
    url.searchParams.set("kind", kind);
    url.searchParams.set("color", color);
    url.searchParams.set("style", style);
    url.searchParams.set("seed", String(seed));
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 240_000);
    const response = await fetch(url.href, {
      method: "POST",
      body,
      headers: { "Content-Type": "image/jpeg" },
      signal: controller.signal,
    }).finally(() => clearTimeout(timer));
    if (!response.ok) return null;
    const blob = await response.blob();
    const uri = await readAsDataUrl(blob);
    // A drawing comes back on plain white; the white round the piece is cleared here.
    return blob.type === "image/jpeg" ? await clearWhite(uri, true) : uri;
  } catch {
    return null;
  }
}

/** A photo or cutout as a JPEG on white, long side at most SERVER_MAX. */
async function jpegOf(uri: string): Promise<Blob | null> {
  const image = await loadImage(uri);
  const k = Math.min(1, SERVER_MAX / Math.max(image.naturalWidth, image.naturalHeight));
  const [canvas, ctx] = canvasOf(image.naturalWidth * k, image.naturalHeight * k);
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
  return new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.92));
}

/**
 * The person redrawn as the app's illustrated figure, in plain basics and in
 * the same pose and framing as the cutout, so pieces still sit where the
 * photo put them. Same pixel size as the cutout. Null without a server.
 */
export async function drawFigure(cutoutUri: string): Promise<string | null> {
  if (!serverAvailable()) return null;
  try {
    const body = await jpegOf(cutoutUri);
    if (!body) return null;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 240_000);
    const response = await fetch(base(CUTOUT_URL.replace(/matte$/, "avatar")), {
      method: "POST",
      body,
      headers: { "Content-Type": "image/jpeg" },
      signal: controller.signal,
    }).finally(() => clearTimeout(timer));
    if (!response.ok) return null;
    return await readAsDataUrl(await response.blob());
  } catch {
    return null;
  }
}

/**
 * The figure drawn from all round (the GPU Space's camera LoRA): a strip of
 * views on white, front first. Null without a server.
 */
export async function turnAround(figureUri: string): Promise<Turn | null> {
  if (!serverAvailable()) return null;
  try {
    const image = await loadImage(figureUri);
    const [canvas, ctx] = canvasOf(image.naturalWidth, image.naturalHeight);
    ctx.drawImage(image, 0, 0);
    const body = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
    if (!body) return null;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 300_000);
    const response = await fetch(base(CUTOUT_URL.replace(/matte$/, "turnaround")), {
      method: "POST",
      body,
      headers: { "Content-Type": "image/png" },
      signal: controller.signal,
    }).finally(() => clearTimeout(timer));
    if (!response.ok) return null;
    const frames = Number(response.headers.get("X-Frames")) || 8;
    return { uri: await readAsDataUrl(await response.blob()), frames };
  } catch {
    return null;
  }
}

const keyed = new Map<string, Promise<string>>();

/**
 * The white around a drawing made see-through: a flood fill from the edges
 * over near-white pixels, so whites inside the figure stay. Cached per image.
 */
export function clearWhite(uri: string, trim = false): Promise<string> {
  const known = keyed.get(`${trim ? "t" : "f"}${uri}`);
  if (known) return known;
  const made = (async () => {
    const image = await loadImage(uri);
    const w = image.naturalWidth;
    const h = image.naturalHeight;
    const [canvas, ctx] = canvasOf(w, h);
    ctx.drawImage(image, 0, 0);
    const data = ctx.getImageData(0, 0, w, h);
    const px = data.data;
    const light = (at: number) => Math.min(px[at * 4], px[at * 4 + 1], px[at * 4 + 2]);
    const seen = new Uint8Array(w * h);
    const queue = new Int32Array(w * h);
    let head = 0;
    let tail = 0;
    const push = (at: number) => {
      if (!seen[at] && light(at) >= 236) {
        seen[at] = 1;
        queue[tail++] = at;
      }
    };
    for (let x = 0; x < w; x++) {
      push(x);
      push((h - 1) * w + x);
    }
    for (let y = 0; y < h; y++) {
      push(y * w);
      push(y * w + w - 1);
    }
    while (head < tail) {
      const at = queue[head++];
      const x = at % w;
      if (x > 0) push(at - 1);
      if (x < w - 1) push(at + 1);
      if (at >= w) push(at - w);
      if (at < w * (h - 1)) push(at + w);
    }
    for (let at = 0; at < w * h; at++) {
      if (seen[at]) {
        // Soft edge: the lighter the pixel, the more see-through.
        px[at * 4 + 3] = Math.round(255 * Math.min(1, Math.max(0, (255 - light(at)) / 19)));
      }
    }
    ctx.putImageData(data, 0, 0);
    if (!trim) return canvas.toDataURL("image/png");
    // Cropped to the figure, with a thin margin, so it stands where a cutout would.
    let x0 = w;
    let y0 = h;
    let x1 = -1;
    let y1 = -1;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        if (px[(y * w + x) * 4 + 3] > 24) {
          if (x < x0) x0 = x;
          if (x > x1) x1 = x;
          if (y < y0) y0 = y;
          if (y > y1) y1 = y;
        }
      }
    }
    if (x1 < 0) return canvas.toDataURL("image/png");
    const pad = Math.round(Math.max(x1 - x0, y1 - y0) * 0.02);
    const left = Math.max(0, x0 - pad);
    const top = Math.max(0, y0 - pad);
    const [crop, cropCtx] = canvasOf(Math.min(w, x1 + pad + 1) - left, Math.min(h, y1 + pad + 1) - top);
    cropCtx.drawImage(canvas, -left, -top);
    return crop.toDataURL("image/png");
  })().catch(() => uri);
  keyed.set(`${trim ? "t" : "f"}${uri}`, made);
  return made;
}

/** A clean card: the cutout centred on a light plate with a soft floor shadow. */
export async function studioPlate(uri: string): Promise<string | null> {
  if (!visionAvailable()) return null;
  try {
    const image = await loadImage(uri);
    const width = 900;
    const height = 1125;
    const [canvas, ctx] = canvasOf(width, height);
    ctx.fillStyle = "#F7F4EF";
    ctx.fillRect(0, 0, width, height);
    const scale = Math.min((width * 0.78) / image.naturalWidth, (height * 0.78) / image.naturalHeight);
    const w = image.naturalWidth * scale;
    const h = image.naturalHeight * scale;
    ctx.shadowColor = "rgba(22,19,17,0.22)";
    ctx.shadowBlur = 34;
    ctx.shadowOffsetY = 18;
    ctx.drawImage(image, (width - w) / 2, (height - h) / 2, w, h);
    return canvas.toDataURL("image/jpeg", 0.9);
  } catch {
    return null;
  }
}

/**
 * Part of a screenshot (a region in fractions of its size) as a JPEG data URL,
 * at most 1280 px on the long side, and the colour that fills most of its middle.
 */
export async function cropRegion(
  uri: string,
  region: Region,
  _size?: { width: number; height: number },
): Promise<{ uri: string; color: ColorName } | null> {
  try {
    const image = await loadImage(uri);
    const sx = region.x * image.naturalWidth;
    const sy = region.y * image.naturalHeight;
    const sw = Math.max(1, region.w * image.naturalWidth);
    const sh = Math.max(1, region.h * image.naturalHeight);
    const k = Math.min(1, 1280 / Math.max(sw, sh));
    const [canvas, ctx] = canvasOf(Math.round(sw * k), Math.round(sh * k));
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(image, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);
    return { uri: canvas.toDataURL("image/jpeg", 0.92), color: colorOfMiddle(canvas) };
  } catch {
    return null;
  }
}

/** The named colour most pixels in the middle of the canvas have; white only when little else is there. */
function colorOfMiddle(canvas: HTMLCanvasElement): ColorName {
  const [small, ctx] = canvasOf(48, 48);
  const w = canvas.width;
  const h = canvas.height;
  ctx.drawImage(canvas, w * 0.25, h * 0.2, w * 0.5, h * 0.6, 0, 0, 48, 48);
  const data = ctx.getImageData(0, 0, 48, 48).data;
  const counts = new Map<ColorName, number>();
  for (let i = 0; i < data.length; i += 4) {
    const name = nameColor(data[i], data[i + 1], data[i + 2]);
    counts.set(name, (counts.get(name) ?? 0) + 1);
  }
  const total = data.length / 4;
  const ranked = [...counts.entries()].sort((a, b) => b[1] - a[1]);
  const coloured = ranked.find(([name]) => name !== "white");
  if (coloured && coloured[1] >= total * 0.2) return coloured[0];
  return ranked[0]?.[0] ?? "black";
}
