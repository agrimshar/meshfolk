// Collects every file in ./sections. Add a section by adding a file; nothing else to edit.
import type { GallerySection } from './types';

const context = require.context('./sections', false, /\.tsx$/);

export const sections: GallerySection[] = context
  .keys()
  .map((key) => (context(key) as { default: GallerySection }).default)
  .sort((a, b) => a.order - b.order || a.title.localeCompare(b.title));
