// Web only (imported by webCamera.web.ts). Only some browsers can read a QR code by themselves
// (`BarcodeDetector`: Chrome on Android and Mac). For the rest expo-camera loads a decoder, and
// that decoder fetches its WebAssembly file from a public CDN: a third party in every scan, and
// the policy of the web build (scripts/web-headers.js) refuses it. This puts the same decoder in
// the browser's place, with the file from our own site (public/scan/).
//
// The file is large (400 KB on the wire), and the line in a full room is slow and drops. So Meet asks
// for it ahead of the first scan (loadDecoder), and it is fetched here and not by the decoder, which
// keeps a failed load and never tries again.
// src/shell/webHeaders.test.ts fails when the file and the package differ.
import type { BarcodeDetector as Detector, BarcodeDetectorOptions } from 'barcode-detector';

import { withTimeLimit } from '@/lib/timeLimit';

const DECODER = '/scan/zxing_reader.wasm';
/** The camera asks at every picture: after a failure it waits this long. */
const AGAIN_AFTER_MS = 2_000;

type Library = typeof import('barcode-detector');
let loading: Promise<Library> | null = null;

async function load(): Promise<Library> {
  const file = withTimeLimit((...args) => fetch(...args))(DECODER).then((answer) => {
    if (!answer.ok) throw new Error(`The decoder answered ${answer.status}`);
    return answer.arrayBuffer();
  });
  const [library, wasmBinary] = await Promise.all([import('barcode-detector'), file]);
  await library.prepareZXingModule({ overrides: { wasmBinary }, fireImmediately: true });
  return library;
}

/** Once; after a failure again when it is next asked for. */
function decoder(): Promise<Library> {
  loading ??= load().catch((error: unknown) => {
    setTimeout(() => (loading = null), AGAIN_AFTER_MS);
    throw error;
  });
  return loading;
}

class OwnBarcodeDetector {
  private detector: Detector | null = null;

  constructor(private readonly options?: BarcodeDetectorOptions) {}

  async detect(source: Parameters<Detector['detect']>[0]) {
    const { BarcodeDetector } = await decoder();
    this.detector ??= new BarcodeDetector(this.options);
    return this.detector.detect(source);
  }
}

const own = typeof window !== 'undefined' && !('BarcodeDetector' in globalThis);
if (own) Object.assign(globalThis, { BarcodeDetector: OwnBarcodeDetector });

/** Ahead of the first scan. Nothing to do where the browser reads codes itself. A failure is no news yet. */
export function loadDecoder(): void {
  if (own) decoder().catch(() => undefined);
}
