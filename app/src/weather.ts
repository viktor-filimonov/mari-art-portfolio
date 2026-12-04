import type { Weather } from "./types";

const DUBAI = "latitude=25.20&longitude=55.27";

function labelFor(code: number): string {
  if (code === 0) return "ясно";
  if (code < 4) return "мало облаков";
  if (code < 50) return "облачно";
  return "осадки";
}

export async function loadWeather(): Promise<Weather> {
  try {
    const response = await fetch(
      `https://api.open-meteo.com/v1/forecast?${DUBAI}&current=temperature_2m,weather_code`,
    );
    if (!response.ok) throw new Error("weather");
    const data = (await response.json()) as {
      current?: { temperature_2m?: number; weather_code?: number };
    };
    const temp = data.current?.temperature_2m;
    const code = data.current?.weather_code;
    if (typeof temp !== "number" || typeof code !== "number") throw new Error("shape");
    return { tempC: Math.round(temp), label: labelFor(code), live: true };
  } catch {
    return { tempC: 28, label: "ясно", live: false };
  }
}
