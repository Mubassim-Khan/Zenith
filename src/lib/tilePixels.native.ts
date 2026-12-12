/** Phone: decode a 256×256 PNG tile into RGBA bytes with Skia (already in the app for the sky). */
import { AlphaType, ColorType, Skia } from '@shopify/react-native-skia';

export async function loadTilePixels(url: string): Promise<Uint8Array | null> {
  try {
    const r = await fetch(url);
    if (!r.ok) return null;
    const data = Skia.Data.fromBytes(new Uint8Array(await r.arrayBuffer()));
    const img = Skia.Image.MakeImageFromEncoded(data);
    if (!img) return null;
    const px = img.readPixels(0, 0, { width: img.width(), height: img.height(), colorType: ColorType.RGBA_8888, alphaType: AlphaType.Unpremul });
    return px ? new Uint8Array(px.buffer, px.byteOffset, px.byteLength) : null;
  } catch { return null; }
}
