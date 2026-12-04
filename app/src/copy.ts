import type { Category, ColorName, Formality, Season } from "./types";

export const categoryLabel: Record<Category, string> = {
  top: "Верх",
  bottom: "Низ",
  dress: "Платье",
  outerwear: "Пальто",
  shoes: "Обувь",
  bag: "Сумка",
  accessory: "Деталь",
};

export const colorLabel: Record<ColorName, string> = {
  black: "Чёрный",
  white: "Белый",
  grey: "Серый",
  navy: "Синий",
  blue: "Голубой",
  oxblood: "Бордо",
  red: "Красный",
  cream: "Сливочный",
  beige: "Беж",
  brown: "Коричневый",
  green: "Зелёный",
  pink: "Розовый",
};

export const seasonLabel: Record<Season, string> = {
  spring: "Весна",
  summer: "Лето",
  autumn: "Осень",
  winter: "Зима",
  all: "Все сезоны",
};

export const formalityLabel: Record<Formality, string> = {
  casual: "Повседневный",
  smart: "Смарт",
  formal: "Вечер",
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

export const seasons: Season[] = ["spring", "summer", "autumn", "winter", "all"];
export const formalities: Formality[] = ["casual", "smart", "formal"];

export function todayISO(): string {
  const dubai = new Date(Date.now() + 4 * 60 * 60 * 1000);
  return dubai.toISOString().slice(0, 10);
}

export function formatDay(iso: string): string {
  const [year, month, day] = iso.split("-");
  const months = ["янв", "фев", "мар", "апр", "мая", "июн", "июл", "авг", "сен", "окт", "ноя", "дек"];
  const index = Number(month) - 1;
  if (!year || !day || index < 0) return iso;
  return `${Number(day)} ${months[index]}`;
}
