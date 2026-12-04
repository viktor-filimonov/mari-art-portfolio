import { manipulateAsync, SaveFormat } from "expo-image-manipulator";

/** Long edge to about 1280 before anything is stored or tagged. */
export async function resizeLongEdge(uri: string, width: number, height: number): Promise<string> {
  try {
    const long = Math.max(width || 0, height || 0);
    if (!long || long <= 1280) {
      const current = await manipulateAsync(uri, [], { compress: 0.86, format: SaveFormat.JPEG });
      return current.uri;
    }
    const action = width >= height ? { resize: { width: 1280 } } : { resize: { height: 1280 } };
    const out = await manipulateAsync(uri, [action], { compress: 0.86, format: SaveFormat.JPEG });
    return out.uri;
  } catch {
    return uri;
  }
}
