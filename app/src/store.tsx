import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Image } from "react-native";
import { todayISO } from "./copy";
import { createAdapter } from "./provider";
import { resizeLongEdge } from "./resize";
import { keep, recall } from "./keep";
import { loadSeed } from "./seed";
import { drawnPieces, idsOf, lookKey, lookPrefix, pieceName, startFrom, worthDrawing } from "./looks";
import type { Avatar, Category, ColorName, Draft, Item, Outfit, Photo, Picked, ScreenName, Tag, Turn } from "./types";
import { analyze, clearWhite, drawFigure, renderLook, serverAvailable, studioPlate, studioShot, visionAvailable } from "./vision";

const topFile = require("../assets/closet/01-top.png") as number;
const skirtFile = require("../assets/closet/02-skirt.png") as number;
const dressFile = require("../assets/closet/03-dress.png") as number;
const bootsFile = require("../assets/closet/04-boots.png") as number;
const bagFile = require("../assets/closet/05-bag.png") as number;
const trousersFile = require("../assets/closet/06-trousers.png") as number;

type AssetMod = number | string | { uri?: string };

function uriOf(mod: AssetMod): string {
  if (typeof mod === "string") return mod;
  if (typeof mod === "object" && mod.uri) return mod.uri;
  if (typeof mod !== "number") return "";
  const resolver = (Image as { resolveAssetSource?: (source: number) => { uri?: string } | null })
    .resolveAssetSource;
  return resolver?.(mod)?.uri ?? "";
}

function uid(prefix: string): string {
  return `${prefix}-${Math.random().toString(36).slice(2, 10)}`;
}

function seedItem(
  ownerId: string,
  mod: number,
  tag: Tag,
): Item {
  const uri = uriOf(mod);
  return {
    ...tag,
    id: uid("item"),
    ownerId,
    cropUri: uri,
    thumbUri: uri,
    sourcePhotoId: "seed",
    beautified: false,
    originalCropUri: uri,
  };
}

function seedCloset(ownerId: string): Item[] {
  return [
    seedItem(ownerId, topFile, { category: "top", colors: ["navy"], pattern: "solid", season: "summer", formality: "casual" }),
    seedItem(ownerId, skirtFile, { category: "bottom", colors: ["grey"], pattern: "striped", season: "autumn", formality: "smart" }),
    seedItem(ownerId, dressFile, { category: "dress", colors: ["cream"], pattern: "solid", season: "summer", formality: "formal" }),
    seedItem(ownerId, bootsFile, { category: "shoes", colors: ["black"], pattern: "solid", season: "winter", formality: "smart" }),
    seedItem(ownerId, bagFile, { category: "bag", colors: ["black"], pattern: "solid", season: "all", formality: "smart" }),
    seedItem(ownerId, trousersFile, { category: "bottom", colors: ["oxblood"], pattern: "solid", season: "autumn", formality: "smart" }),
  ];
}

/** One piece marked on a screenshot: its crop, what it is and its colour. */
export type ShotPiece = { uri: string; kind: NonNullable<Item["kind"]>; category: Category; color: ColorName };

type Store = {
  screen: ScreenName;
  setScreen: (screen: ScreenName) => void;
  ownerId: string;
  /** False until the closet has been loaded. */
  ready: boolean;
  items: Item[];
  photos: Photo[];
  outfits: Outfit[];
  avatar: Avatar | null;
  drafts: Draft[];
  busy: boolean;
  /** What the on-device models are doing right now, for the wait. */
  progress: string;
  ingest: (assets: Picked[]) => Promise<void>;
  /** The screenshot being marked up, from a shop page or a post. */
  shot: Picked | null;
  openShot: (shot: Picked) => void;
  /** Pieces marked on the screenshot go to review, then are redrawn on their own. */
  addShotPieces: (pieces: ShotPiece[]) => Promise<void>;
  updateDraft: (id: string, patch: Partial<Draft>) => void;
  beautifyDraft: (id: string) => Promise<void>;
  confirmReview: () => void;
  discardReview: () => void;
  /** Pieces to put on the figure the next time try-on opens. */
  wearNext: string[];
  setWearNext: (ids: string[]) => void;
  saveOutfit: (input: { itemIds: string[]; wornDate: string; occasion: string; photoUri?: string; avatarId?: string }) => void;
  saveAvatar: (uri: string) => Promise<void>;
  /** Redraw the current figure as the illustrated one (server only). */
  drawAvatar: () => Promise<void>;
  /** Show the drawn figure or the photo cutout. */
  showDrawnFigure: (drawn: boolean) => void;
  /** Take a piece out of the closet, with every look drawn with it. */
  removeItem: (id: string) => void;
  /** Drawn looks on this device, by look name (see looks.ts), and the looks being drawn now. */
  looks: Record<string, string>;
  looksReady: boolean;
  drawingLooks: Record<string, true>;
  /** Draw the figure in these pieces; a look drawn before, or being drawn, is not drawn again. */
  drawLook: (worn: Item[]) => Promise<string | null>;
  /** Each drawn look from all round, once it has been turned. */
  turns: Record<string, Turn>;
  keepTurn: (key: string, turn: Turn) => void;
  adapter: ReturnType<typeof createAdapter>;
};

/** Looks being drawn, by name, so a look asked for twice is drawn once. */
const pendingLooks = new Map<string, Promise<string | null>>();
/** Draws asked for on screen right now, and when the last one ended: drawing ahead waits for them. */
let asked = 0;
let askedEnded = 0;
const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const ownerId = "local";

const Ctx = createContext<Store | null>(null);

export function StoreProvider({ children }: { children: ReactNode }) {
  const adapter = useMemo(() => createAdapter(), []);
  const [screen, setScreen] = useState<ScreenName>("closet");
  const [ready, setReady] = useState(false);
  const [items, setItems] = useState<Item[]>([]);
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [outfits, setOutfits] = useState<Outfit[]>([]);
  const [avatar, setAvatar] = useState<Avatar | null>(null);
  const [drafts, setDrafts] = useState<Draft[]>([]);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState("");
  const [wearNext, setWearNext] = useState<string[]>([]);
  const [shot, setShot] = useState<Picked | null>(null);
  const [looks, setLooks] = useState<Record<string, string>>({});
  const [looksReady, setLooksReady] = useState(false);
  const [drawingLooks, setDrawingLooks] = useState<Record<string, true>>({});
  const [turns, setTurns] = useState<Record<string, Turn>>({});
  // The latest of what the drawing reads, for work that outlives a render.
  const live = useRef({ items, outfits, avatar, busy, looks });
  live.current = { items, outfits, avatar, busy, looks: live.current.looks };

  // Drawn looks and turntables are kept on this device: a look drawn once is never drawn again.
  useEffect(() => {
    let alive = true;
    void Promise.all([recall<Record<string, string>>("looks"), recall<Record<string, Turn>>("turns")]).then(([kept, turned]) => {
      if (!alive) return;
      if (kept) {
        live.current.looks = { ...kept, ...live.current.looks };
        setLooks(live.current.looks);
      }
      if (turned) setTurns((current) => ({ ...turned, ...current }));
      setLooksReady(true);
    });
    return () => {
      alive = false;
    };
  }, []);
  useEffect(() => {
    if (!looksReady) return;
    const timer = setTimeout(() => void keep("looks", looks), 400);
    return () => clearTimeout(timer);
  }, [looksReady, looks]);
  useEffect(() => {
    if (looksReady) void keep("turns", turns);
  }, [looksReady, turns]);
  const keepTurn = (key: string, turn: Turn) => setTurns((current) => ({ ...current, [key]: turn }));

  const draw = (worn: Item[], ahead: boolean): Promise<string | null> => {
    const figure = live.current.avatar;
    if (!figure || !worn.length) return Promise.resolve(null);
    const key = lookKey(figure, worn);
    const done = live.current.looks[key];
    if (done) return Promise.resolve(done);
    const pending = pendingLooks.get(key);
    if (pending) return pending;
    const job = (async () => {
      if (!ahead) asked += 1;
      setDrawingLooks((current) => ({ ...current, [key]: true }));
      try {
        const prefix = lookPrefix(figure);
        const pieces = drawnPieces(worn);
        const wanted = new Set(pieces.map((item) => item.id));
        // A look with some of these pieces being drawn now is waited for, then dressed further.
        const under = [...pendingLooks].filter(([other]) => other !== key && other.startsWith(prefix) && idsOf(other).every((id) => wanted.has(id)));
        await Promise.all(under.map(([, other]) => other));
        const from = startFrom(live.current.looks, prefix, pieces, live.current.items);
        const adding = from ? pieces.filter((item) => !from.ids.includes(item.id)) : pieces;
        const answer = await renderLook(
          from ? from.uri : figure.cutoutUri,
          adding.map((item) => ({ uri: item.cropUri, name: pieceName(item) })),
          figure.drawn ? "illustrated" : "photo",
          Boolean(from),
        );
        // A drawing comes back on white; the white around the figure is cleared here.
        const uri = answer && figure.drawn ? await clearWhite(answer, true) : answer;
        if (uri) {
          live.current.looks = { ...live.current.looks, [key]: uri };
          setLooks(live.current.looks);
        }
        return uri;
      } finally {
        if (!ahead) {
          asked -= 1;
          askedEnded = Date.now();
        }
        pendingLooks.delete(key);
        setDrawingLooks((current) => {
          const next = { ...current };
          delete next[key];
          return next;
        });
      }
    })();
    pendingLooks.set(key, job);
    return job;
  };
  const drawLook = (worn: Item[]) => draw(worn, false);

  // With the drawn figure, each piece is put on it in the background as soon as it is in the
  // closet (then the saved looks), so trying it on shows at once and a look with it needs only
  // the pieces added. What is asked for on screen goes first: this waits for it.
  const drawingAhead = useRef(false);
  const failedAhead = useRef(new Set<string>());
  useEffect(() => {
    if (!ready || !looksReady || !avatar?.drawn || !serverAvailable() || drawingAhead.current) return;
    drawingAhead.current = true;
    void (async () => {
      let misses = 0;
      try {
        while (misses < 2) {
          const { items: closet, outfits: saved, avatar: figure, busy: working, looks: drawn } = live.current;
          if (!figure?.drawn) break;
          const next = worthDrawing(closet, saved).find((worn) => {
            const key = lookKey(figure, worn);
            return !drawn[key] && !pendingLooks.has(key) && !failedAhead.current.has(key);
          });
          if (!next) break;
          if (working || asked > 0 || Date.now() - askedEnded < 1500) {
            await pause(800);
            continue;
          }
          const uri = await draw(next, true);
          if (uri) misses = 0;
          else {
            misses += 1;
            failedAhead.current.add(lookKey(figure, next));
          }
        }
      } finally {
        drawingAhead.current = false;
      }
    })();
  }, [ready, looksReady, avatar, items, outfits]);

  const removeItem = (id: string) => {
    setItems((current) => current.filter((item) => item.id !== id));
    setOutfits((current) =>
      current
        .map((outfit) => ({ ...outfit, itemIds: outfit.itemIds.filter((entry) => entry !== id) }))
        .filter((outfit) => outfit.itemIds.length > 0),
    );
    const without = <T,>(record: Record<string, T>) =>
      Object.fromEntries(Object.entries(record).filter(([key]) => !idsOf(key).includes(id)));
    live.current.looks = without(live.current.looks);
    setLooks(live.current.looks);
    setTurns((current) => without(current));
    setWearNext((current) => current.filter((entry) => entry !== id));
  };

  // No sign-in: the closet lives on this device, kept between visits.
  // The first time, a build may ship its own closet next to the page (./seed/seed.json);
  // otherwise it opens on the drawn samples.
  useEffect(() => {
    let live = true;
    void (async () => {
      const kept = await recall<{ items: Item[]; outfits: Outfit[]; avatar: Avatar | null }>("closet");
      if (kept?.items?.length) {
        if (!live) return;
        setItems(kept.items);
        setOutfits(kept.outfits ?? []);
        setAvatar(kept.avatar ?? null);
        setReady(true);
        return;
      }
      const seed = await loadSeed(ownerId);
      if (!live) return;
      setItems(seed ? seed.items : seedCloset(ownerId));
      setAvatar(seed ? seed.avatar : null);
      setReady(true);
    })();
    return () => {
      live = false;
    };
  }, []);

  // Each change to the closet is kept, a moment after it settles.
  useEffect(() => {
    if (!ready) return;
    const timer = setTimeout(() => void keep("closet", { items, outfits, avatar }), 800);
    return () => clearTimeout(timer);
  }, [ready, items, outfits, avatar]);

  const ingest = async (assets: Picked[]) => {
    setBusy(true);
    const nextDrafts: Draft[] = [];
    const nextPhotos: Photo[] = [];
    try {
      for (const asset of assets) {
        const resized = await resizeLongEdge(asset.uri, asset.width, asset.height);
        const photo: Photo = {
          id: uid("photo"),
          ownerId,
          uri: resized,
          createdAt: new Date().toISOString(),
        };
        nextPhotos.push(photo);
        // On-device first: split an outfit photo into its pieces.
        const parsed = visionAvailable() ? await analyze(resized, setProgress).catch(() => null) : null;
        if (parsed?.garments.length) {
          for (const garment of parsed.garments) {
            const tag: Tag = {
              category: garment.category,
              colors: [garment.color],
              pattern: "solid",
              season: garment.color === "cream" || garment.color === "white" || garment.color === "pink" ? "summer" : "all",
              formality: garment.kind === "dress" ? "smart" : "casual",
            };
            const dupes = await adapter.duplicates(tag, items);
            nextDrafts.push({
              ...tag,
              id: uid("draft"),
              ownerId,
              cropUri: garment.uri,
              thumbUri: garment.uri,
              originalCropUri: garment.uri,
              sourcePhotoId: photo.id,
              beautified: false,
              fit: garment.fit,
              kind: garment.kind,
              sourceUri: resized,
              selected: true,
              showing: "crop",
              notice: dupes.length ? "Looks like one you already have" : undefined,
            });
          }
          continue;
        }
        const cut = await adapter.cutout(resized);
        const tagged = await adapter.tag(cut.cropUri);
        for (const tag of tagged.items) {
          const second = await adapter.tagCrop(cut.cropUri, tag);
          const finalTag = second ?? tag;
          const dupes = await adapter.duplicates(finalTag, items);
          nextDrafts.push({
            ...finalTag,
            id: uid("draft"),
            ownerId,
            cropUri: cut.cropUri,
            thumbUri: cut.cropUri,
            originalCropUri: cut.cropUri,
            sourcePhotoId: photo.id,
            beautified: false,
            selected: true,
            showing: "crop",
            notice: dupes.length ? "Looks like one you already have" : undefined,
          });
        }
      }
      setPhotos((current) => [...nextPhotos, ...current]);
      setDrafts(nextDrafts);
      setScreen("review");
    } finally {
      setBusy(false);
      setProgress("");
    }
    // Then each piece is redrawn in the app's illustrated look, one at a time.
    if (serverAvailable()) await drawDrafts(nextDrafts);
  };

  const openShot = (picked: Picked) => {
    setShot(picked);
    setScreen("screenshot");
  };

  const addShotPieces = async (pieces: ShotPiece[]) => {
    if (!pieces.length) return;
    const photoId = uid("shot");
    const made: Draft[] = [];
    for (const piece of pieces) {
      const tag: Tag = {
        category: piece.category,
        colors: [piece.color],
        pattern: "solid",
        season: piece.color === "cream" || piece.color === "white" || piece.color === "pink" ? "summer" : "all",
        formality: piece.kind === "dress" || piece.kind === "jacket" ? "smart" : "casual",
      };
      const dupes = await adapter.duplicates(tag, items);
      // Until it is redrawn, a shop shot on white shows as a cutout; anything else as cropped.
      const cut = await clearWhite(piece.uri, true);
      made.push({
        ...tag,
        id: uid("draft"),
        ownerId,
        cropUri: cut,
        thumbUri: cut,
        originalCropUri: cut,
        sourcePhotoId: photoId,
        beautified: false,
        kind: piece.kind,
        sourceUri: piece.uri,
        selected: true,
        showing: "crop",
        notice: dupes.length ? "Looks like one you already have" : undefined,
      });
    }
    setDrafts(made);
    setScreen("review");
    if (serverAvailable()) await drawDrafts(made);
  };

  const drawDrafts = async (list: Draft[]) => {
    const todo = list.filter((draft) => draft.sourceUri && draft.kind);
    if (!todo.length) return;
    setBusy(true);
    try {
      for (const [at, draft] of todo.entries()) {
        setProgress(todo.length > 1 ? `Drawing your pieces, ${at + 1} of ${todo.length}` : "Drawing your piece, a few seconds");
        const shot = await studioShot(draft.sourceUri!, draft.kind!, draft.colors[0]);
        if (shot) {
          updateDraft(draft.id, { cropUri: shot, thumbUri: shot, beautified: true, showing: "studio", notice: undefined });
        }
      }
    } finally {
      setBusy(false);
      setProgress("");
    }
  };

  const updateDraft = (id: string, patch: Partial<Draft>) => {
    setDrafts((current) => current.map((draft) => (draft.id === id ? { ...draft, ...patch } : draft)));
  };

  const beautifyDraft = async (id: string) => {
    const draft = drafts.find((item) => item.id === id);
    if (!draft) return;
    let shot: string | null = null;
    if (draft.sourceUri && draft.kind) {
      setBusy(true);
      setProgress("Drawing this piece, a few seconds");
      try {
        // A second go asks for a different drawing.
        const seed = draft.beautified ? Math.floor(Math.random() * 1e9) + 1 : 0;
        shot = await studioShot(draft.sourceUri, draft.kind, draft.colors[0], "illustrated", seed);
      } finally {
        setBusy(false);
        setProgress("");
      }
    }
    const plate = shot ? null : await studioPlate(draft.originalCropUri);
    const result = shot
      ? { uri: shot, applied: true, engine: "studio" }
      : plate
        ? { uri: plate, applied: true, engine: "local-plate" }
        : await adapter.beautify(draft.originalCropUri);
    if (!result.applied) {
      updateDraft(id, { notice: "Kept the cutout" });
      return;
    }
    updateDraft(id, {
      cropUri: result.uri,
      thumbUri: result.engine === "studio" ? result.uri : draft.thumbUri,
      beautified: true,
      showing: "studio",
      notice: result.engine === "local-plate" ? "Clean plate, made on this device" : undefined,
    });
  };

  const confirmReview = () => {
    const chosen = drafts.filter((draft) => draft.selected);
    if (!chosen.length) return;
    const saved: Item[] = chosen.map((draft) => ({
      id: uid("item"),
      ownerId,
      category: draft.category,
      colors: draft.colors,
      pattern: draft.pattern,
      season: draft.season,
      formality: draft.formality,
      cropUri: draft.showing === "studio" ? draft.cropUri : draft.originalCropUri,
      thumbUri: draft.showing === "studio" ? draft.cropUri : draft.originalCropUri,
      fit: draft.fit,
      kind: draft.kind,
      sourcePhotoId: draft.sourcePhotoId,
      beautified: draft.beautified && draft.showing === "studio",
      originalCropUri: draft.originalCropUri,
    }));
    setItems((current) => [...saved, ...current]);
    const byPhoto = new Map<string, Item[]>();
    for (const item of saved) {
      const list = byPhoto.get(item.sourcePhotoId) ?? [];
      list.push(item);
      byPhoto.set(item.sourcePhotoId, list);
    }
    const made: Outfit[] = [];
    for (const [photoId, group] of byPhoto) {
      // Pieces from a screenshot are not an outfit someone wore.
      if (photoId.startsWith("shot")) continue;
      const photo = photos.find((item) => item.id === photoId) ?? nextPhotosOf(photoId);
      made.push({
        id: uid("outfit"),
        ownerId,
        itemIds: group.map((item) => item.id),
        wornDate: todayISO(),
        occasion: "",
        photoUri: photo?.uri,
      });
    }
    setOutfits((current) => [...made, ...current]);
    setDrafts([]);
    setScreen("closet");
  };

  const discardReview = () => {
    setDrafts([]);
    setScreen("add");
  };

  const saveOutfit: Store["saveOutfit"] = (input) => {
    setOutfits((current) => [
      {
        id: uid("outfit"),
        ownerId,
        itemIds: input.itemIds,
        wornDate: input.wornDate,
        occasion: input.occasion,
        photoUri: input.photoUri,
        avatarId: input.avatarId,
      },
      ...current,
    ]);
  };

  const saveAvatar = async (uri: string) => {
    setBusy(true);
    try {
      const resized = await resizeLongEdge(uri, 0, 0);
      const parsed = visionAvailable() ? await analyze(resized, setProgress).catch(() => null) : null;
      if (parsed) {
        let drawn: string | null = null;
        if (serverAvailable()) {
          setProgress("Drawing your figure, about a minute");
          drawn = await drawFigure(parsed.person.uri);
        }
        setAvatar({
          id: uid("avatar"),
          ownerId,
          cutoutUri: drawn ?? parsed.person.uri,
          baseUri: drawn ?? parsed.person.baseUri,
          createdAt: new Date().toISOString(),
          size: { w: parsed.person.width, h: parsed.person.height },
          slots: parsed.slots,
          drawn: Boolean(drawn),
          drawnUri: drawn ?? undefined,
          photoUri: parsed.person.uri,
          photoBaseUri: parsed.person.baseUri,
        });
      } else {
        const cut = await adapter.cutout(resized);
        const created = await adapter.createAvatar(cut.cropUri);
        setAvatar({
          id: uid("avatar"),
          ownerId,
          cutoutUri: created.cutoutUri,
          createdAt: new Date().toISOString(),
        });
      }
      setScreen("tryon");
    } finally {
      setBusy(false);
      setProgress("");
    }
  };

  const drawAvatar = async () => {
    if (!avatar) return;
    if (avatar.drawnUri) {
      showDrawnFigure(true);
      return;
    }
    const photoUri = avatar.photoUri ?? avatar.cutoutUri;
    setBusy(true);
    setProgress("Drawing your figure, about a minute");
    try {
      const drawn = await drawFigure(photoUri);
      if (!drawn) return;
      setAvatar((current) =>
        current
          ? {
              ...current,
              cutoutUri: drawn,
              baseUri: drawn,
              drawn: true,
              drawnUri: drawn,
              photoUri,
              photoBaseUri: current.photoBaseUri ?? current.baseUri,
            }
          : current,
      );
    } finally {
      setBusy(false);
      setProgress("");
    }
  };

  const showDrawnFigure = (drawn: boolean) => {
    setAvatar((current) => {
      if (!current) return current;
      if (drawn && current.drawnUri) return { ...current, cutoutUri: current.drawnUri, baseUri: current.drawnUri, drawn: true };
      if (!drawn && current.photoUri) {
        return { ...current, cutoutUri: current.photoUri, baseUri: current.photoBaseUri ?? current.photoUri, drawn: false };
      }
      return current;
    });
  };

  const value: Store = {
    screen,
    setScreen,
    ownerId,
    ready,
    items,
    photos,
    outfits,
    avatar,
    drafts,
    busy,
    progress,
    ingest,
    shot,
    openShot,
    addShotPieces,
    updateDraft,
    beautifyDraft,
    confirmReview,
    discardReview,
    wearNext,
    setWearNext,
    saveOutfit,
    saveAvatar,
    drawAvatar,
    showDrawnFigure,
    removeItem,
    looks,
    looksReady,
    drawingLooks,
    drawLook,
    turns,
    keepTurn,
    adapter,
  };

  // Lets scripts/make-seed.mjs read the closet out of a headless browser.
  if (process.env.EXPO_PUBLIC_EXPOSE_STORE) (globalThis as { __wardrobe?: Store }).__wardrobe = value;

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

function nextPhotosOf(_id: string): Photo | undefined {
  return undefined;
}

export function useStore(): Store {
  const value = useContext(Ctx);
  if (!value) throw new Error("store");
  return value;
}
