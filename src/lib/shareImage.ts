import { Platform, type View } from 'react-native';
import type { ComponentRef, RefObject } from 'react';

/** 1080 px wide, whatever the screen */
const OUT = 1080;

/** Turns a view into a picture and hands it to the system's share sheet (on the web: shares it if the browser can, else saves it). Returns a message only when it failed. */
export async function shareView(ref: RefObject<ComponentRef<typeof View> | null>, size: { w: number; h: number }, name: string): Promise<string | null> {
  try {
    // loaded when first needed: most launches never share anything
    const { captureRef } = await import('react-native-view-shot');
    const out = { format: 'png', quality: 1 } as const;
    if (Platform.OS === 'web') {
      const uri = await captureRef(ref, { ...out, result: 'data-uri' });
      const file = new File([await (await fetch(uri)).blob()], `${name}.png`, { type: 'image/png' });
      if (navigator.canShare?.({ files: [file] })) { await navigator.share({ files: [file] }).catch(() => {}); return null; }
      const a = document.createElement('a');
      a.href = uri; a.download = file.name; a.click();
      return null;
    }
    const Sharing = await import('expo-sharing');
    if (!(await Sharing.isAvailableAsync())) return 'This phone has no way to share pictures.';
    const { PixelRatio } = await import('react-native');
    const k = OUT / size.w / PixelRatio.get();
    const uri = await captureRef(ref, { ...out, result: 'tmpfile', fileName: name, width: size.w * k, height: size.h * k });
    await Sharing.shareAsync(uri, { mimeType: 'image/png', UTI: 'public.png', dialogTitle: 'Share' });
    return null;
  } catch { return 'The picture could not be made. Try again.'; }
}
