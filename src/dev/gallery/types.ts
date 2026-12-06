import type { ComponentType } from 'react';

/**
 * One gallery section. Each file in ./sections default-exports one of these; the gallery
 * lists every file there on its own (sorted by `order`, then `title`).
 */
export type GallerySection = {
  /** The component's exported name: "Button". */
  title: string;
  /** Where it lives: "src/components/Button.tsx". */
  file: string;
  /** Built or contract. A contract section renders the frames' props and shows "not implemented" until built. */
  status: 'built' | 'contract';
  /** Sort key: foundations 10s, controls 20s, content 30s, lists 40s, chat 50s, meet 60s, overlays 70s. */
  order: number;
  Component: ComponentType;
};

export function defineSection(section: GallerySection): GallerySection {
  return section;
}
