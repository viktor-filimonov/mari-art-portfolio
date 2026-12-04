import { createContext, useContext, useMemo, useState, type ReactNode } from "react";
import { Image } from "react-native";
import { todayISO } from "./copy";
import { createAdapter } from "./provider";
import { resizeLongEdge } from "./resize";
import type { Avatar, Draft, Item, Outfit, Photo, ScreenName, Tag } from "./types";

const sampleFront = require("../assets/avatar/sample.png") as number;
const sampleBack = require("../assets/avatar/sample-back.png") as number;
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

type Picked = { uri: string; width: number; height: number };

type Store = {
  screen: ScreenName;
  setScreen: (screen: ScreenName) => void;
  ownerId: string;
  enter: (email: string) => void;
  items: Item[];
  photos: Photo[];
  outfits: Outfit[];
  avatar: Avatar | null;
  drafts: Draft[];
  busy: boolean;
  ingest: (assets: Picked[]) => Promise<void>;
  updateDraft: (id: string, patch: Partial<Draft>) => void;
  beautifyDraft: (id: string) => Promise<void>;
  confirmReview: () => void;
  saveOutfit: (input: { itemIds: string[]; wornDate: string; occasion: string; photoUri?: string; avatarId?: string }) => void;
  saveAvatar: (uri: string) => Promise<void>;
  adapter: ReturnType<typeof createAdapter>;
};

const Ctx = createContext<Store | null>(null);

export function StoreProvider({ children }: { children: ReactNode }) {
  const adapter = useMemo(() => createAdapter(), []);
  const [screen, setScreen] = useState<ScreenName>("enter");
  const [ownerId, setOwnerId] = useState("");
  const [items, setItems] = useState<Item[]>([]);
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [outfits, setOutfits] = useState<Outfit[]>([]);
  const [avatar, setAvatar] = useState<Avatar | null>(null);
  const [drafts, setDrafts] = useState<Draft[]>([]);
  const [busy, setBusy] = useState(false);

  const enter = (email: string) => {
    const owner = email.trim() || "локально";
    setOwnerId(owner);
    setItems(seedCloset(owner));
    setAvatar({
      id: "avatar-sample",
      ownerId: owner,
      cutoutUri: uriOf(sampleFront),
      backUri: uriOf(sampleBack),
      createdAt: new Date().toISOString(),
    });
    setScreen("closet");
  };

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
            notice: dupes.length ? "Похоже на уже сохранённое" : undefined,
          });
        }
      }
      setPhotos((current) => [...nextPhotos, ...current]);
      setDrafts(nextDrafts);
      setScreen("review");
    } finally {
      setBusy(false);
    }
  };

  const updateDraft = (id: string, patch: Partial<Draft>) => {
    setDrafts((current) => current.map((draft) => (draft.id === id ? { ...draft, ...patch } : draft)));
  };

  const beautifyDraft = async (id: string) => {
    const draft = drafts.find((item) => item.id === id);
    if (!draft) return;
    const result = await adapter.beautify(draft.originalCropUri);
    if (!result.applied) {
      updateDraft(id, { notice: "Оставили вырезку" });
      return;
    }
    updateDraft(id, {
      cropUri: result.uri,
      beautified: true,
      showing: "studio",
      notice: result.engine === "local-plate" ? "Местная студия" : undefined,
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
      thumbUri: draft.thumbUri,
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
    const resized = await resizeLongEdge(uri, 0, 0);
    const cut = await adapter.cutout(resized);
    const created = await adapter.createAvatar(cut.cropUri);
    setAvatar({
      id: uid("avatar"),
      ownerId,
      cutoutUri: created.cutoutUri,
      createdAt: new Date().toISOString(),
    });
    setScreen("tryon");
  };

  const value: Store = {
    screen,
    setScreen,
    ownerId,
    enter,
    items,
    photos,
    outfits,
    avatar,
    drafts,
    busy,
    ingest,
    updateDraft,
    beautifyDraft,
    confirmReview,
    saveOutfit,
    saveAvatar,
    adapter,
  };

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
