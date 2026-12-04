import { Platform } from "react-native";
import type { Avatar, Item, Slots, Tag } from "./types";

/**
 * Optional closet shipped beside a web build: ./seed/seed.json plus the
 * images it names. Personal photos stay out of the repository; a private
 * build can still open on a real closet.
 */

type SeedFile = {
  items: (Tag & { file: string; drawnFile?: string; kind?: Item["kind"]; fit?: { w: number; h: number } })[];
  avatar?: { file: string; baseFile?: string; drawnFile?: string; turnFile?: string; turnFrames?: number; size: { w: number; h: number }; slots: Slots };
};

export async function loadSeed(ownerId: string): Promise<{ items: Item[]; avatar: Avatar | null } | null> {
  if (Platform.OS !== "web" || typeof document === "undefined") return null;
  try {
    const root = new URL("./seed/", document.baseURI).href;
    const response = await fetch(`${root}seed.json`);
    if (!response.ok) return null;
    const seed = (await response.json()) as SeedFile;
    if (!Array.isArray(seed.items) || !seed.items.length) return null;
    // A drawn version, when the seed has one, is what the closet shows; the cutout stays as the original.
    const items: Item[] = seed.items.map(({ file, drawnFile, ...rest }, index) => ({
      ...rest,
      id: `seed-${index}`,
      ownerId,
      cropUri: root + (drawnFile ?? file),
      thumbUri: root + (drawnFile ?? file),
      originalCropUri: root + file,
      sourcePhotoId: "seed",
      beautified: Boolean(drawnFile),
    }));
    const figure = seed.avatar;
    const photoBase = figure?.baseFile ? root + figure.baseFile : undefined;
    const drawn = figure?.drawnFile ? root + figure.drawnFile : undefined;
    const avatar: Avatar | null = figure
      ? {
          id: "seed-avatar",
          ownerId,
          cutoutUri: drawn ?? root + figure.file,
          baseUri: drawn ?? photoBase,
          createdAt: new Date().toISOString(),
          size: figure.size,
          slots: figure.slots,
          drawn: Boolean(drawn),
          drawnUri: drawn,
          photoUri: root + figure.file,
          photoBaseUri: photoBase,
          turn: figure.turnFile ? { uri: root + figure.turnFile, frames: figure.turnFrames ?? 8 } : undefined,
        }
      : null;
    return { items, avatar };
  } catch {
    return null;
  }
}
