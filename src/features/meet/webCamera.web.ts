import { loadDecoder } from './webBarcodeDetector';

/** Meet calls this once its code is on screen: whoever shows a code scans the next one. */
export const readyToScan = loadDecoder;

// The web camera starts at the browser's default size (640 by 480 in Chrome). A code 30 cm away
// is then about 67px wide, too small to read (75px reads with zxing, 150px with every decoder).
// Ask the running camera for up to 1920px; the browser takes the nearest size the camera has.
// The constraints expo-camera set (facing mode, torch) are kept.
export function sharpenWebCamera(container: unknown): void {
  if (typeof HTMLElement === 'undefined' || !(container instanceof HTMLElement)) return;
  const stream = container.querySelector('video')?.srcObject;
  if (typeof MediaStream === 'undefined' || !(stream instanceof MediaStream)) return;
  for (const track of stream.getVideoTracks()) {
    void track
      .applyConstraints({ ...track.getConstraints(), width: { ideal: 1920 }, height: { ideal: 1920 } })
      .catch(() => undefined);
  }
}
