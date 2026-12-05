/**
 * Drawn looks: which pieces a look holds, how it is named, and which drawn look a new one
 * can start from. Kept apart from the store so the rules read in one place.
 */
import type { Avatar, Category, Item, Outfit } from "./types";

/** Bumped when the drawing itself changes, so looks kept from before are drawn afresh. */
export const LOOKS_VERSION = "v2";

/** What the drawing gets: the top or dress first, then bottom, shoes, bag; three at most. */
const order: Category[] = ["dress", "top", "outerwear", "bottom", "shoes", "bag", "accessory"];
export const drawnPieces = (worn: Item[]) =>
  [...worn].sort((a, b) => order.indexOf(a.category) - order.indexOf(b.category)).slice(0, 3);

/** Putting a piece on takes off whatever it cannot be worn with. */
export function putOn(current: Item[], item: Item): Item[] {
  const kept = current.filter((entry) => {
    if (item.category === "dress") return entry.category !== "top" && entry.category !== "bottom" && entry.category !== "dress";
    if (item.category === "top" || item.category === "bottom") return entry.category !== item.category && entry.category !== "dress";
    return entry.category !== item.category;
  });
  return [...kept, item];
}

/** A drawn look belongs to the figure it was drawn on: the start of its name says which. */
export function lookPrefix(avatar: Avatar | null): string {
  const print = avatar ? `${avatar.cutoutUri.length}${avatar.cutoutUri.slice(-12).replace(/[:+]/g, "")}` : "";
  return `${LOOKS_VERSION}.${avatar?.id ?? ""}.${print}:${avatar?.drawn ? "drawn" : "photo"}:`;
}

export const lookKey = (avatar: Avatar | null, worn: Item[]) =>
  lookPrefix(avatar) + worn.map((item) => item.id).sort().join("+");

/** The pieces a look's name holds. */
export const idsOf = (key: string) => key.slice(key.lastIndexOf(":") + 1).split("+").filter(Boolean);

/** No colour in the name: a wrong guess would win over the picture. */
export const pieceName = (item: Item) =>
  (item.kind === "pants" ? "trousers" : (item.kind ?? item.category)).toLowerCase();

/**
 * A look already drawn with some of these pieces (the most of them) is dressed further, so what
 * was on stays as it was drawn. It may also wear pieces now swapped for others of the same kind
 * (other shoes, another bag): the new piece replaces them. Null: the bare figure is dressed.
 */
export function startFrom(looks: Record<string, string>, prefix: string, pieces: Item[], items: Item[]) {
  const wanted = new Set(pieces.map((item) => item.id));
  let best: { uri: string; ids: string[]; shared: number } | null = null;
  for (const [key, uri] of Object.entries(looks)) {
    if (!key.startsWith(prefix)) continue;
    const ids = idsOf(key);
    const shared = ids.filter((id) => wanted.has(id));
    if (!shared.length || shared.length >= wanted.size) continue;
    const adding = new Set(pieces.filter((item) => !ids.includes(item.id)).map((item) => item.category));
    const swapped = ids.filter((id) => !wanted.has(id)).map((id) => items.find((item) => item.id === id)?.category);
    if (!swapped.every((category) => category && adding.has(category))) continue;
    if (!best || shared.length > best.shared) best = { uri, ids, shared: shared.length };
  }
  return best;
}

/**
 * What is worth drawing before it is asked for: each piece on its own, newest first (any look
 * with it then needs only the pieces added), then the saved looks, newest first.
 */
export function worthDrawing(items: Item[], outfits: Outfit[]): Item[][] {
  const singles = items.map((item) => [item]);
  const saved = outfits.slice(0, 8).map((outfit) =>
    outfit.itemIds
      .map((id) => items.find((item) => item.id === id))
      .filter((item): item is Item => item != null)
      .reduce(putOn, [] as Item[]),
  );
  return [...singles, ...saved.filter((worn) => worn.length > 1)];
}
