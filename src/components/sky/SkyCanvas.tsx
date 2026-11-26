// Native: Skia is available synchronously.
import SkyCanvasImpl, { type SkyCanvasProps } from './SkyCanvasImpl';

export type { SkyCanvasProps };
export function SkyCanvas(props: SkyCanvasProps) {
  return <SkyCanvasImpl {...props} />;
}
