/** Native cameras read codes themselves; some browsers fetch what they need first (webBarcodeDetector.ts). */
export function readyToScan(): void {}

/** Native cameras choose their own size; only the web needs this (webCamera.web.ts). */
export function sharpenWebCamera(container: unknown): void {
  void container;
}
