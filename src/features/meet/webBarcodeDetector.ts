// Web only (imported by webCamera.web.ts). Only some browsers can read a QR code by themselves
// (`BarcodeDetector`: Chrome on Android and Mac). For the rest expo-camera loads a decoder, and
// that decoder fetches its WebAssembly file from a public CDN: a third party in every scan, and
// the policy of the web build (scripts/web-headers.js) refuses it. This puts the same decoder in
// the browser's place, with the file from our own site (public/scan/).
// src/shell/webHeaders.test.ts fails when the file and the package differ.
import type { BarcodeDetector as Detector, BarcodeDetectorOptions } from 'barcode-detector';

const DECODER = '/scan/zxing_reader.wasm';

class OwnBarcodeDetector {
  private detector: Promise<Detector> | null = null;

  constructor(private readonly options?: BarcodeDetectorOptions) {
    // Ahead of the first picture. A failed load is no news yet: detect() tries again.
    this.load().catch(() => undefined);
  }

  private load(): Promise<Detector> {
    this.detector ??= import('barcode-detector').then(
      ({ BarcodeDetector, setZXingModuleOverrides }) => {
        setZXingModuleOverrides({ locateFile: () => DECODER });
        return new BarcodeDetector(this.options);
      },
      (error: unknown) => {
        this.detector = null;
        throw error;
      },
    );
    return this.detector;
  }

  async detect(source: Parameters<Detector['detect']>[0]) {
    return (await this.load()).detect(source);
  }
}

if (typeof window !== 'undefined' && !('BarcodeDetector' in globalThis)) {
  Object.assign(globalThis, { BarcodeDetector: OwnBarcodeDetector });
}
