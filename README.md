# Wardrobe

A personal closet. An outfit photo becomes separate item cards, a review screen keeps the ones you want, and your own cut-out figure stands on a podium so you can try pieces on.

The old portfolio site is gone. This repository is the app.

## App

Expo (React Native), English UI. Without `EXPO_PUBLIC_SUPABASE_URL` everything runs locally: no Supabase and no model keys.

```sh
cd app
npm install
npx expo start          # native
npm run build           # web: static site in app/dist
npx serve dist
```

`npm run build` (`scripts/build-web.mjs`) copies the WASM runtime into `public/ort`, downloads the two models into `public/models` once (about 55 MB, git-ignored), runs the Expo web export, and makes every path relative so `dist` opens from any folder or static host. Set `MODEL_SUFFIX=.wasm` for hosts that only serve known file types.

There is no sign-in: the closet lives on the device. It opens with drawn sample pieces, unless the build ships its own closet (below).

Four tabs: Closet (search, category tabs, colour and season filters), Try on (your figure on a podium, tap a piece to wear it, the look listed beside it), Looks (saved outfits) and Today (a suggestion for the weather). On a wide screen Try on becomes three columns: browse, figure, your look. Shared pieces live in `src/ui.tsx`, `src/icons.tsx` and `src/theme.ts`.

## On-device vision (web)

`src/vision.web.ts` runs two open models in the browser through onnxruntime-web (WASM, one thread). Photos never leave the page.

| Job | Model | Size | Licence |
| --- | --- | --- | --- |
| Split an outfit into pieces | SegFormer-B2 clothes (`Xenova/segformer_b2_clothes`, 8-bit) | 29 MB | MIT |
| Cut the person out | MODNet (`Xenova/modnet`) | 26 MB | Apache-2.0 |

One photo, about ten seconds on a laptop:

1. The parser reads the whole frame and finds the person.
2. It reads again on a square crop around them; the two readings are averaged (either framing alone mistakes some skirts for dresses).
3. MODNet gives a soft matte of the person. A bag keeps the parser's outline, because the matte drops held objects.
4. Each piece (top, skirt or trousers, dress, shoes, bag) is cut with its class mask times the matte, and gets a colour name from its own pixels.
5. For the figure, the same pass records where each kind of piece sits on the body, and makes a second cutout with the clothes toned down to a plain slip. Try-on lays a piece over that slip at its true size against the body.

What this is and is not: pieces are real pixels, so nothing is invented, but they keep their creases and whatever covered them (hair, an arm, a bag strap). Try-on is a collage, not a re-draped garment. Clean catalogue shots and real try-on need generative models on a GPU (see `supabase/functions/wardrobe`).

Models compared on real outfit photos before choosing: MODNet (26 MB, 0.2 s), MODNet 8-bit (broken mattes), ormbg (44 MB, keeps railings), ISNet (44 MB, halos at the feet), BiRefNet-lite (224 MB, the cleanest). BiRefNet-lite cannot run in the browser at all: under onnxruntime-web the fixed 1024×1024 export runs out of WASM's 4 GB address space (the 115 MB fp16 file too). It is the cutter to use once there is a server stage; the browser keeps MODNet.

On native builds `src/vision.ts` is a stand-in; that job belongs to Apple Vision or ML Kit.

### Cutout server (Hugging Face Space)

BiRefNet-lite cuts the person out far more cleanly than MODNet but cannot run in the browser, so it runs on a server: `space/server.py` (Starlette) serves the web build and `POST /api/matte` (image in, greyscale PNG matte out, about 10 s a photo on a free CPU). A build made with `EXPO_PUBLIC_CUTOUT_URL=./api/matte` sends the person crop there and falls back to MODNet in the browser if the server fails. The clothes parser still runs in the browser.

```sh
HF_TOKEN=... python3 space/deploy.py        # builds the app, pushes a private Space <you>/wardrobe
```

The Dockerfile downloads the models and the WASM runtime at build time, so the Space repository holds only the server and the static app. Docker Spaces need a Hugging Face PRO account. The Space stays private while it ships the seed.

The server sharpens the figure on the podium. It barely changes the item cards: their shape comes from the clothes parser, and creases and covered parts stay until a generative step redraws them.

### The drawn look: figure, pieces and try-on (GPU Space)

`space-gpu/` is a private Gradio Space on ZeroGPU (included with Hugging Face PRO). By default it runs Qwen-Image-Edit-2511 (Apache-2.0, not gated) with the Lightning 8-step LoRA (4-step for try-on) and the QIE-2511-Extract-Outfit LoRA; `BACKEND=klein` switches to FLUX.2-klein-base-9B with fal.ai's try-off and try-on LoRAs (gated, non-commercial licence). The wardrobe server calls it with `gradio_client`:

Everything is drawn in one look (the `STYLE` prompt in `space-gpu/app.py`: a fashion-lookbook illustration with thin ink lines and flat gouache colour), so the figure and the pieces belong together. `style=photo` gives the photographic version instead.

- `POST /api/avatar` (the person's cutout in): the person redrawn as the app's figure, same pose and framing, in a plain cream tank top and shorts so pieces can go on top; same pixel size as the cutout, so the collage slots still fit. Runs when a figure is made, and from "Draw my figure" on Try on for an existing one. "Drawn figure" / "Photo figure" switches between the two.
- `POST /api/studio?kind=&color=&style=&seed=` (outfit photo in): that garment taken off the person and drawn alone, then cut out with BiRefNet. Runs on every scanned piece as soon as Review opens; "Cutout" / "Drawn" / "Draw again" on Review.
- Add pieces also takes a screenshot (chosen, or pasted on the web): draw a box round a piece in a shop page or a post, say what it is (the colour is guessed from the middle of the box), and each piece goes through `/api/studio` to be redrawn on its own. Drawing a piece takes about 5 seconds on the server once the GPU is warm: one 8-step edit on a 768x1024 canvas, drawn matte, keeping any logo or print that is on the piece (finished where it is partly hidden) and adding none (`STUDIO_STEPS`, `STUDIO_W`, `STUDIO_H` on the GPU Space), returned on white for the app to clear, with no server cutout. Several pieces can come from one screenshot; they are saved as pieces, not as a worn outfit.
- `POST /api/tryon` (JSON: person and up to three pieces as data URLs, a top or dress first, plus style): the figure redrawn wearing them. With the drawn figure, Try on has no collage: the figure is redrawn a moment after each change, and each look is kept. A piece added to a look already drawn is drawn onto that look (`keep` in the JSON), so what was on stays as it was; a piece swapped for another of the same kind replaces it there, and the drawn look stays on the figure while the next one is drawn. Piece names sent to the model carry no colour, so a wrong colour guess cannot change a piece. Drawn looks, turntables and the closet itself are kept on the device (IndexedDB, `app/src/keep.ts`), so a look drawn once is shown at once on later visits; bumping `LOOKS_VERSION` in `app/src/looks.ts` draws them afresh. With the drawn figure, each piece is put on it in the background as soon as it is in the closet, then the saved looks (`worthDrawing` in `looks.ts`), so trying a piece on shows at once and a look with it needs only the added pieces drawn; what is asked for on screen goes first. The server also keeps each drawn look by its exact request (up to 400, until a restart), so the same look asked for from another device comes back without the GPU. The Canvas tab has three parts. Dress Me shows the closet as rows that swipe sideways (tops, bottoms, shoes, or a dress; bags on a tap); the piece in the middle of each row is chosen, Shuffle picks at random, and the look is drawn on the figure beside it (in a sheet on a phone). Canvas is a free board (4:5, `app/src/screens/BoardScreen.tsx`): pieces from the closet, pictures from a file or the clipboard and a line of text are moved, scaled (corners, pinch or trackpad), turned (the dot above, two fingers), stacked, flipped and duplicated, with snapping to the middle, undo and redo, keys (Delete, arrows, Cmd+D, Cmd+Z) and Save image; the closet pieces on it are put on the figure beside it. Moodboards lists the boards, kept on the device. Tapping a piece in the Closet opens it, to try it on or remove it; removing it also drops the looks drawn with it. Try-on is tuned for speed, about 3 seconds on the server once the GPU is warm: 4 steps on a 448x896 canvas, with the reference images encoded at that size rather than 1 MP (`TRYON_STEPS`, `TRYON_SIDE`, `TRYON_AREA` on the GPU Space change that).
- `POST /api/turnaround` (the figure in): eight views all round as one strip, front first, drawn with fal's camera LoRA for Qwen-Image-Edit-2511 (Apache-2.0). The app clears the white around them and shows a turntable that turns on its own and by a sideways drag. Runs for the drawn figure and for every drawn look.

A private build can ship a drawn closet: `seed.json` takes `drawnFile` per piece and `drawnFile`, `turnFile` and `turnFrames` for the figure. With the variable `REDRAW_SEED=1` and `seed-src/jobs.json` in the Space, the server draws them from the source photos and prints them to its log.

The wardrobe Space needs a read token as its `HF_TOKEN` secret to call the private GPU Space (the calls then count against the owner's ZeroGPU quota). `python3 space/deploy.py --gpu` pushes both. Setting the variable `SELFTEST=1` on the wardrobe Space makes it run both steps on the shipped closet at startup and print small previews in its log (figure, drawn pieces, the drawn figure dressed, and the photographic versions).

### Shipping your own closet

Personal photos are not in this repository. To open a private web build on your own pieces:

```sh
EXPO_PUBLIC_EXPOSE_STORE=1 npm run build && npx serve dist -l 8765 &
node scripts/make-seed.mjs --avatar me.jpg look1.jpg look2.jpg   # needs Playwright
npm run build
```

`make-seed.mjs` drives the built app in a headless browser and writes the cutouts to `public/seed` (git-ignored); the app reads `./seed/seed.json` when it starts.


## Hosting the app on Vercel

The web app can also be served from Vercel, with the server and the GPU staying on the private Hugging Face Spaces. `vercel.json` at the repository root builds `app/` (the same `build-web.mjs`, so the two open models ship with it) and sends every `/api/*` call through `api/proxy.js` to the wardrobe Space, adding the Space token there, so neither Space has to be public and the token never reaches the browser. `app/public/seed` is not in git, so a Vercel build carries no personal photos: it opens on the drawn sample closet.

1. In Vercel, add a project from this repository with the root directory left at the repository root (framework: Other; `vercel.json` sets the rest).
2. Environment variables: `HF_TOKEN`, a Hugging Face read token that can open the private Space; optionally `ACCESS_CODE`, which closes the app and its `/api` behind a code entered once per device (`middleware.js`, `api/enter.js`), so the GPU quota is not spent by strangers; optionally `HF_SPACE_URL` if the Space is not `vfilimonov-wardrobe`.
3. Deploy. Functions may run up to 300 s (the turntable and a cold GPU take long); Vercel limits request and response bodies to 4.5 MB, which the app's images stay under.

## Pipeline spike

No API key required. Live Gemini calls are skipped and the script says so.

```sh
pip install -r pipeline/requirements.txt
python3 pipeline/run.py pipeline/fixtures
```

Optional studio step (still does not call a paid API; originals stay for revert):

```sh
python3 pipeline/run.py pipeline/fixtures --beautify
```

Flow: long edge to about 1280, local luminance cutout, one structured tag call, a second call only when the crop disagrees. Counts are written to `pipeline/RESULTS.md`. Fixtures are simple drawn flats.

## Supabase

`supabase/migrations/001_schema.sql` is Auth, items, photos, outfits, avatars. Duplicate hints use tags. pgvector is created only when the extension exists.

`supabase/functions/wardrobe` is the model adapter. `GEMINI_API_KEY` and `FAL_KEY` are read there, never in the client. The client sends only `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_ANON_KEY` when you want the remote adapter.
