import { manipulateAsync, SaveFormat } from "expo-image-manipulator";
import type { ColorName, Parsed, Region } from "./types";

/**
 * Native stand-in. On device the same job belongs to Apple Vision / ML Kit;
 * the browser build (vision.web.ts) runs open models through WASM instead.
 */

export type Progress = (message: string) => void;

export function visionAvailable(): boolean {
  return false;
}

export async function analyze(_uri: string, _progress?: Progress): Promise<Parsed | null> {
  return null;
}

/** A garment redrawn as a studio shot by the server's generative step. */
export async function studioShot(
  _photoUri: string,
  _kind: string,
  _color: string,
  _style?: DrawStyle,
  _seed?: number,
): Promise<string | null> {
  return null;
}

export function serverAvailable(): boolean {
  return false;
}

export type LookPiece = { uri: string; name: string };

export type DrawStyle = "illustrated" | "photo";

export async function drawFigure(_cutoutUri: string): Promise<string | null> {
  return null;
}

export async function renderLook(_personUri: string, _pieces: LookPiece[], _style?: DrawStyle, _keep?: boolean): Promise<string | null> {
  return null;
}

export async function studioPlate(_uri: string): Promise<string | null> {
  return null;
}

export async function turnAround(_figureUri: string): Promise<{ uri: string; frames: number } | null> {
  return null;
}

export async function clearWhite(uri: string, _trim?: boolean): Promise<string> {
  return uri;
}

/** Part of a screenshot as a JPEG; the colour is left for the person to pick. */
export async function cropRegion(
  uri: string,
  region: Region,
  size?: { width: number; height: number },
): Promise<{ uri: string; color: ColorName } | null> {
  if (!size) return null;
  try {
    const out = await manipulateAsync(
      uri,
      [
        {
          crop: {
            originX: Math.round(region.x * size.width),
            originY: Math.round(region.y * size.height),
            width: Math.round(region.w * size.width),
            height: Math.round(region.h * size.height),
          },
        },
      ],
      { compress: 0.9, format: SaveFormat.JPEG },
    );
    return { uri: out.uri, color: "black" };
  } catch {
    return null;
  }
}
