# Гардероб

A personal closet. Photos become item cards, a review screen keeps the ones you want, and a sample avatar turns slowly on a podium so you can try pieces on.

The old portfolio site is gone. This repository is the app.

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

Flow: long edge to about 1280, local luminance cutout, one structured tag call, a second call only when the crop disagrees. Beautify is off unless you pass `--beautify`. Apple Vision and ML Kit are not available on Linux; the script uses the local fallback and does not call fal SAM 3. Counts are written to `pipeline/RESULTS.md`.

Fixtures are simple flats plus `pipeline/fixtures/body-other.jpg`, a different person used only as a cutout example. She is not the avatar.

## App

Expo, Russian UI. Without `EXPO_PUBLIC_SUPABASE_URL` the app uses the same adapter interface locally: no Supabase and no model keys.

```sh
cd app
npm install
npx expo start
```

Web: `npx expo start --web`.

Sign in with any email, or leave it blank. The closet opens with sample pieces. **Аватар** shows the sample figure: a local cutout of one frontal full-body photo, turning on a low round pedestal. The turn is a local illusion (one full rotation, linear, no bounce), not a generated face and not a 3D model. Drop a closet item onto her to try it on. **Сохранить образ** keeps that set.

Camera, gallery multi-pick, review (uncheck, category, «Сделать красиво» with before / after and revert), closet search and filters, outfit canvas, wear dates, and a daily suggestion (Open-Meteo, or a local weather stub) are in the same app.

## Supabase

`supabase/migrations/001_schema.sql` is Auth, items, photos, outfits, avatars. Duplicate hints use tags. pgvector is created only when the extension exists.

`supabase/functions/wardrobe` is the model adapter. `GEMINI_API_KEY` and `FAL_KEY` are read there, never in the client. The client sends only `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_ANON_KEY` when you want the remote adapter.
