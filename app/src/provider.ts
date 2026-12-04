import type {
  Category,
  ColorName,
  Item,
  Tag,
  TryOnSlot,
  WardrobeAdapter,
  Weather,
} from "./types";

/**
 * Local stand-in for the Edge Function adapter.
 * On device, cutout would be Apple Vision or ML Kit. fal SAM 3 runs only when
 * that mask is empty. Model keys stay in the Edge Function, never here.
 * With no GEMINI_API_KEY / try-on key, every call is this deterministic stub.
 */

const categories: Category[] = ["top", "bottom", "dress", "outerwear", "shoes", "bag", "accessory"];
const colors: ColorName[] = ["black", "navy", "cream", "oxblood", "grey", "beige", "brown"];

function hash(value: string): number {
  let total = 0;
  for (let i = 0; i < value.length; i += 1) total = (total * 33 + value.charCodeAt(i)) >>> 0;
  return total;
}

function tagFrom(uri: string, salt = 0): Tag {
  const value = hash(uri + String(salt));
  const category = categories[value % categories.length];
  const color = colors[value % colors.length];
  const season = color === "black" ? "all" : color === "cream" || color === "navy" ? "summer" : "autumn";
  const formality = category === "dress" ? "formal" : category === "shoes" || category === "bag" ? "smart" : "casual";
  return {
    category,
    colors: [color],
    pattern: value % 4 === 0 ? "striped" : "solid",
    season,
    formality,
  };
}

export function slotFor(category: Category): TryOnSlot {
  if (category === "shoes") return "shoes";
  if (category === "bag" || category === "accessory") return "bag";
  if (category === "outerwear") return "outer";
  if (category === "bottom" || category === "dress") return "bottom";
  return "top";
}

function score(item: Item, season: Item["season"], formality: Item["formality"], tempC: number): number {
  let value = 0;
  if (item.season === season || item.season === "all") value += 2;
  if (item.formality === formality) value += 2;
  if (tempC >= 26 && (item.category === "outerwear" || item.season === "winter")) value -= 3;
  if (tempC < 14 && item.category === "outerwear") value += 3;
  return value;
}

export const localAdapter: WardrobeAdapter = {
  async cutout(uri) {
    return { cropUri: uri, empty: false, engine: "local-stub" };
  },
  async tag(uri) {
    return { items: [tagFrom(uri)], live: false };
  },
  async tagCrop(uri, previous) {
    const next = tagFrom(uri, 1);
    if (next.category === previous.category) return null;
    return next;
  },
  async beautify(uri) {
    return { uri, applied: true, engine: "local-plate" };
  },
  async suggest({ items, weather, occasion }) {
    const season: Item["season"] =
      weather.tempC >= 26 ? "summer" : weather.tempC >= 18 ? "spring" : weather.tempC >= 10 ? "autumn" : "winter";
    const formality: Item["formality"] =
      occasion.toLowerCase() === "evening" ? "formal" : occasion.toLowerCase() === "office" ? "smart" : "casual";
    const best = (pool: Category[]) =>
      items
        .filter((item) => pool.includes(item.category))
        .sort((a, b) => score(b, season, formality, weather.tempC) - score(a, season, formality, weather.tempC))[0];
    const ids: string[] = [];
    const dress = formality === "formal" ? best(["dress"]) : undefined;
    if (dress && score(dress, season, formality, weather.tempC) >= 2) {
      ids.push(dress.id);
    } else {
      const top = best(["top", "dress"]);
      const bottom = best(["bottom"]);
      if (top) ids.push(top.id);
      if (bottom && bottom.id !== top?.id) ids.push(bottom.id);
    }
    const shoes = best(["shoes"]);
    if (shoes && score(shoes, season, formality, weather.tempC) >= 1) ids.push(shoes.id);
    const bag = best(["bag"]);
    if (bag) ids.push(bag.id);
    const note = weather.tempC >= 26 ? "Hot. Keep it light." : weather.tempC < 14 ? "Cool out." : "A mild day.";
    return { itemIds: ids, note };
  },
  async duplicates(item, closet) {
    return closet
      .filter(
        (saved) =>
          saved.category === item.category && saved.colors.some((color) => item.colors.includes(color)),
      )
      .slice(0, 1)
      .map((saved) => ({ id: saved.id, reason: "tags" }));
  },
  async createAvatar(uri) {
    return { cutoutUri: uri, engine: "local-stub" };
  },
  async tryOn({ item }) {
    return { engine: "composite-stub", slot: slotFor(item.category) };
  },
};

class EdgeAdapter implements WardrobeAdapter {
  constructor(
    private readonly base: string,
    private readonly anon: string,
  ) {}

  private async call<T>(body: Record<string, unknown>): Promise<T> {
    const response = await fetch(`${this.base.replace(/\/$/, "")}/functions/v1/wardrobe`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${this.anon}`,
        apikey: this.anon,
      },
      body: JSON.stringify(body),
    });
    if (!response.ok) throw new Error("edge");
    return (await response.json()) as T;
  }

  async cutout(uri: string) {
    try {
      return await this.call<{ cropUri: string; empty: boolean; engine: string }>({ action: "cutout", uri });
    } catch {
      return localAdapter.cutout(uri);
    }
  }
  async tag(uri: string) {
    try {
      return await this.call<{ items: Tag[]; live: boolean }>({ action: "tag", uri });
    } catch {
      return localAdapter.tag(uri);
    }
  }
  async tagCrop(uri: string, previous: Tag) {
    try {
      const result = await this.call<{ item: Tag | null }>({ action: "tag_crop", uri, previous });
      return result.item;
    } catch {
      return localAdapter.tagCrop(uri, previous);
    }
  }
  async beautify(uri: string) {
    try {
      return await this.call<{ uri: string; applied: boolean; engine: string }>({ action: "beautify", uri });
    } catch {
      return localAdapter.beautify(uri);
    }
  }
  async suggest(input: { items: Item[]; weather: Weather; occasion: string }) {
    try {
      return await this.call<{ itemIds: string[]; note: string }>({ action: "suggest", ...input });
    } catch {
      return localAdapter.suggest(input);
    }
  }
  duplicates(item: Tag, closet: Item[]) {
    return localAdapter.duplicates(item, closet);
  }
  async createAvatar(uri: string) {
    try {
      return await this.call<{ cutoutUri: string; engine: string }>({ action: "avatar", uri });
    } catch {
      return localAdapter.createAvatar(uri);
    }
  }
  async tryOn(input: { avatarUri: string; item: Item }) {
    try {
      return await this.call<{ engine: string; slot: TryOnSlot }>({
        action: "try_on",
        uri: input.avatarUri,
        category: input.item.category,
      });
    } catch {
      return localAdapter.tryOn(input);
    }
  }
}

export function createAdapter(): WardrobeAdapter {
  const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
  const anon = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anon) return localAdapter;
  return new EdgeAdapter(url, anon);
}
