import type { Parsed } from "./types";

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

export async function renderLook(_personUri: string, _pieces: LookPiece[], _style?: DrawStyle): Promise<string | null> {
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
