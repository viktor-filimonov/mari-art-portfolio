import { Platform } from "react-native";
import type { Avatar, Item, Slots, Tag } from "./types";

/**
 * Optional closet shipped beside a web build: ./seed/seed.json plus the
 * images it names. Personal photos stay out of the repository; a private
 * build can still open on a real closet.
 */

type SeedFile = {
  items: (Tag & { file: string; fit?: { w: number; h: number } })[];
  avatar?: { file: string; baseFile?: string; size: { w: number; h: number }; slots: Slots };
};

export async function loadSeed(ownerId: string): Promise<{ items: Item[]; avatar: Avatar | null } | null> {
  if (Platform.OS !== "web" || typeof document === "undefined") return null;
  try {
    const root = new URL("./seed/", document.baseURI).href;
    const response = await fetch(`${root}seed.json`);
    if (!response.ok) return null;
    const seed = (await response.json()) as SeedFile;
    if (!Array.isArray(seed.items) || !seed.items.length) return null;
    const items: Item[] = seed.items.map(({ file, ...rest }, index) => ({
      ...rest,
      id: `seed-${index}`,
      ownerId,
      cropUri: root + file,
      thumbUri: root + file,
      originalCropUri: root + file,
      sourcePhotoId: "seed",
      beautified: false,
    }));
    const avatar: Avatar | null = seed.avatar
      ? {
          id: "seed-avatar",
          ownerId,
          cutoutUri: root + seed.avatar.file,
          baseUri: seed.avatar.baseFile ? root + seed.avatar.baseFile : undefined,
          createdAt: new Date().toISOString(),
          size: seed.avatar.size,
          slots: seed.avatar.slots,
        }
      : null;
    return { items, avatar };
  } catch {
    return null;
  }
}
