// How big the faces and their words are on the bloom. Pure: NetworkGraph takes the first size in
// which everybody fits (firstThatFits), so a short window or large text gets smaller faces, and
// then fewer words, before anything touches.
import type { NodeMetrics } from './geometry';

export type FaceSize = 'chain' | 'md' | 'bloomSm';

export type NodeSize = NodeMetrics & {
  /** The Avatar size. */
  face: FaceSize;
  /** The type style of the name. */
  name: 'bloomName' | 'captionStrong';
  /** Lines of what they can help with, under the name. */
  lines: 0 | 1 | 2;
};

/** The words under a name: both things where they fit on two lines, else the first alone, never one cut off. */
export function helpLine(
  helps: readonly string[] | undefined,
  { lines = 0, lineCharWidth = 0, maxNameWidth, namePadX }: Pick<NodeMetrics, 'lines' | 'lineCharWidth' | 'maxNameWidth' | 'namePadX'>,
): string | undefined {
  if (!helps || helps.length === 0 || lines === 0) return undefined;
  const both = helps.join(', ');
  return lines === 2 && both.length * lineCharWidth <= 2 * (maxNameWidth - 2 * namePadX) ? both : helps[0];
}

/** Up to this many people get a larger face, and what they can help with under their name. */
export const FEW = 3;
/** Under this width (theme.layout.compactWidth) a face is 44px and its name one type step down. */
const COMPACT_WIDTH = 360;

/** Average width of a character: 13px medium, 12px medium, 12px regular. */
const CHAR = { bloomName: 7.2, captionStrong: 6.65, line: 6.3 } as const;
/** The line height those are drawn at without larger text. */
const LINE = 16;
/** The surface behind the words reaches 1px over and under them. */
const PILL_PAD = 2;

export type SizeInput = {
  people: number;
  width: number;
  /** Line heights on screen, at the person's text size. */
  line: { bloomName: number; captionStrong: number; caption: number };
  /** Avatar sizes in px (avatarSizes). */
  faces: Record<FaceSize | 'me', number>;
  /** theme.space */
  gap: number;
  padX: number;
};

/** For the empty place of a map with nobody: the same faces, without words. */
export function placeSizes({ faces }: SizeInput): [NodeSize, ...NodeSize[]] {
  const size = (face: FaceSize): NodeSize => ({
    face,
    name: 'bloomName',
    lines: 0,
    avatar: faces[face],
    halo: 0,
    gap: 0,
    nameHeight: 0,
    namePadX: 0,
    charWidth: 0,
    maxNameWidth: 0,
    meRadius: faces.me / 2 + 6,
  });
  return [size('chain'), size('md'), size('bloomSm')];
}

/** The sizes to try, the most generous first. */
export function nodeSizes({ people, width, line, faces, gap, padX }: SizeInput): [NodeSize, ...NodeSize[]] {
  const size = (face: FaceSize, name: NodeSize['name'], lines: NodeSize['lines'], maxNameWidth: number): NodeSize => ({
    face,
    name,
    lines,
    avatar: faces[face],
    // .mf-avatar--bloom: 3px surface, then 1px outline.
    halo: 4,
    gap,
    nameHeight: line[name] + PILL_PAD + lines * line.caption,
    namePadX: padX,
    charWidth: (CHAR[name] * line[name]) / LINE,
    lineCharWidth: lines > 0 ? (CHAR.line * line.caption) / LINE : 0,
    maxNameWidth,
    meRadius: faces.me / 2 + 6,
  });
  // At large text the caption outgrows the name, whose style stops growing sooner.
  const small = size('bloomSm', line.captionStrong <= line.bloomName ? 'captionStrong' : 'bloomName', 0, 96);
  const usual = width < COMPACT_WIDTH ? [small] : [size('md', 'bloomName', 0, 96), small];
  if (people > FEW) return usual as [NodeSize, ...NodeSize[]];
  return [
    size('chain', 'bloomName', 2, 144),
    size('md', 'bloomName', 2, 112),
    size('md', 'bloomName', 1, 88),
    ...usual,
  ];
}
