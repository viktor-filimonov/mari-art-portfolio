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

export type Avatar = {
  id: string;
  ownerId: string;
  cutoutUri: string;
  backUri?: string;
  createdAt: string;
};

export type Weather = {
  tempC: number;
  label: string;
  live: boolean;
};

export type TryOnSlot = "top" | "bottom" | "shoes" | "bag" | "outer";

export type ScreenName =
  | "enter"
  | "closet"
  | "add"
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
