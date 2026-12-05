export type Category =
  | "top"
  | "bottom"
  | "dress"
  | "outerwear"
  | "shoes"
  | "bag"
  | "accessory";

export type Season = "spring" | "summer" | "autumn" | "winter" | "all";
export type Formality = "casual" | "smart" | "formal";
export type ColorName =
  | "black"
  | "white"
  | "grey"
  | "navy"
  | "blue"
  | "oxblood"
  | "red"
  | "cream"
  | "beige"
  | "brown"
  | "green"
  | "pink";

export type Tag = {
  category: Category;
  colors: ColorName[];
  pattern: string;
  season: Season;
  formality: Formality;
};

export type Item = Tag & {
  id: string;
  ownerId: string;
  cropUri: string;
  thumbUri: string;
  sourcePhotoId: string;
  beautified: boolean;
  originalCropUri: string;
  /** Size on the wearer, as a share of their height. Set when cut from an outfit photo. */
  fit?: { w: number; h: number };
  /** What the clothes parser called it; names the piece for the studio step. */
  kind?: "top" | "skirt" | "pants" | "dress" | "jacket" | "shoes" | "bag";
  /** The outfit photo it was cut from, while it is still in memory. */
  sourceUri?: string;
};

export type Draft = Item & {
  selected: boolean;
  showing: "crop" | "studio";
  notice?: string;
};

export type Photo = {
  id: string;
  ownerId: string;
  uri: string;
  createdAt: string;
};

export type Outfit = {
  id: string;
  ownerId: string;
  itemIds: string[];
  wornDate: string;
  occasion: string;
  photoUri?: string;
  avatarId?: string;
};

/** Views of the figure all round, side by side in one image, front first, then clockwise. */
export type Turn = { uri: string; frames: number };

export type Avatar = {
  id: string;
  ownerId: string;
  cutoutUri: string;
  /** The same cutout with the clothes toned down to a plain slip, shown under tried-on pieces. */
  baseUri?: string;
  backUri?: string;
  createdAt: string;
  /** Pixel size of the cutout and where each kind of piece sits on it (0..1). */
  size?: { w: number; h: number };
  slots?: Slots;
  /** True when cutoutUri is the illustrated figure drawn by the server. */
  drawn?: boolean;
  /** The figure drawn by the server, kept to switch back to it. */
  drawnUri?: string;
  /** The photo cutout and its toned-down base, kept to switch back to them. */
  photoUri?: string;
  photoBaseUri?: string;
  /** The drawn figure from all round, for the turntable. */
  turn?: Turn;
};

export type Box = { x: number; y: number; w: number; h: number };
export type Slots = Partial<Record<"top" | "bottom" | "dress" | "shoes" | "bag", Box>>;

export type ParsedGarment = {
  kind: "top" | "skirt" | "pants" | "dress" | "shoes" | "bag";
  category: Category;
  uri: string;
  color: ColorName;
  fit: { w: number; h: number };
};

/** What on-device vision reads from one outfit photo. */
export type Parsed = {
  person: { uri: string; baseUri: string; width: number; height: number };
  slots: Slots;
  garments: ParsedGarment[];
};

export type Weather = {
  tempC: number;
  label: string;
  live: boolean;
};

export type TryOnSlot = "top" | "bottom" | "shoes" | "bag" | "outer";

export type ScreenName =
  | "closet"
  | "board"
  | "add"
  | "screenshot"
  | "review"
  | "outfit"
  | "day"
  | "avatar"
  | "tryon";

export interface WardrobeAdapter {
  cutout(uri: string): Promise<{ cropUri: string; empty: boolean; engine: string }>;
  tag(uri: string): Promise<{ items: Tag[]; live: boolean }>;
  tagCrop(uri: string, previous: Tag): Promise<Tag | null>;
  beautify(uri: string): Promise<{ uri: string; applied: boolean; engine: string }>;
  suggest(input: {
    items: Item[];
    weather: Weather;
    occasion: string;
  }): Promise<{ itemIds: string[]; note: string }>;
  duplicates(item: Tag, closet: Item[]): Promise<{ id: string; reason: string }[]>;
  createAvatar(uri: string): Promise<{ cutoutUri: string; engine: string }>;
  tryOn(input: { avatarUri: string; item: Item }): Promise<{ engine: string; slot: TryOnSlot }>;
}

/** A rectangle as fractions of an image's width and height. */
export type Region = { x: number; y: number; w: number; h: number };

/** A picked or pasted image, with its size in pixels. */
export type Picked = { uri: string; width: number; height: number };
