import type { Category, ColorName, Formality, Season } from "./types";

export const categoryLabel: Record<Category, string> = {
  top: "Top",
  bottom: "Bottom",
  dress: "Dress",
  outerwear: "Coat",
  shoes: "Shoes",
  bag: "Bag",
  accessory: "Accessory",
};

export const colorLabel: Record<ColorName, string> = {
  black: "Black",
  white: "White",
  grey: "Grey",
  navy: "Navy",
  blue: "Blue",
  oxblood: "Oxblood",
  red: "Red",
  cream: "Cream",
  beige: "Beige",
  brown: "Brown",
  green: "Green",
  pink: "Pink",
};

export const seasonLabel: Record<Season, string> = {
  spring: "Spring",
  summer: "Summer",
  autumn: "Autumn",
  winter: "Winter",
  all: "All seasons",
};

export const formalityLabel: Record<Formality, string> = {
  casual: "Casual",
  smart: "Smart",
  formal: "Evening",
};

export const categories: Category[] = [
  "top",
  "bottom",
  "dress",
  "outerwear",
  "shoes",
  "bag",
  "accessory",
];

export const occasions = ["Everyday", "Office", "Evening"] as const;

export const seasons: Season[] = ["spring", "summer", "autumn", "winter", "all"];
export const formalities: Formality[] = ["casual", "smart", "formal"];

export function todayISO(): string {
  const dubai = new Date(Date.now() + 4 * 60 * 60 * 1000);
  return dubai.toISOString().slice(0, 10);
}

export function formatDay(iso: string): string {
  const [year, month, day] = iso.split("-");
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const index = Number(month) - 1;
  if (!year || !day || index < 0) return iso;
  return `${Number(day)} ${months[index]}`;
}
