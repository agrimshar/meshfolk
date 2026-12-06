// Confetti for the Connected popup (F12): the pieces, and where each one is at a time.
// Pure, so it runs in tests and, as a worklet, on the UI thread (Confetti.tsx).
import type { ColorToken } from '@/theme';

export const CONFETTI_COUNT = 40;
/** sand, sage, moss, tan, blush (tokens.json names them tintMist, tintFog, tintPine, tintTan, tintPeach) and accent. */
export const CONFETTI_COLORS = ['tintMist', 'tintFog', 'tintPine', 'tintTan', 'tintPeach', 'accent'] as const satisfies readonly ColorToken[];
/** Each piece starts up to this late, so the burst is not one flat ring. */
export const CONFETTI_MAX_DELAY_MS = 60;

/** Small rounded rectangles (60%) and dots. */
const RECT = { width: 6, height: 10, radius: 2 };
const DOT = { width: 7, height: 7, radius: 3.5 };
const RECT_SHARE = 0.6;
/** Burst directions, degrees from the right, screen y down: -90 is straight up. */
const ANGLE_DEG = [-160, -20] as const;
/** Start speed, px/s. */
const SPEED = [260, 520] as const;
/** Air drag (1/s) and the speed a piece falls at once the burst is spent (px/s). */
const DRAG = 3;
const FALL = 360;
/** The last part of the flight fades out. */
const FADE_S = 0.4;
/** Side-to-side drift: px and Hz. Spin: degrees per second, either way. */
const SWAY = [6, 14] as const;
const SWAY_HZ = [1, 2.2] as const;
const SPIN = [180, 720] as const;

export type ConfettiPiece = {
  color: (typeof CONFETTI_COLORS)[number];
  width: number;
  height: number;
  radius: number;
  /** Start speed, px/s. */
  vx: number;
  vy: number;
  /** ms after the burst. */
  delay: number;
  sway: number;
  swayHz: number;
  phase: number;
  spin: number;
  rotate0: number;
};

export function confettiPieces(count = CONFETTI_COUNT, random: () => number = Math.random): ConfettiPiece[] {
  const between = ([a, b]: readonly [number, number]) => a + (b - a) * random();
  return Array.from({ length: count }, (_, i) => {
    const shape = random() < RECT_SHARE ? RECT : DOT;
    const angle = (between(ANGLE_DEG) * Math.PI) / 180;
    const speed = between(SPEED);
    return {
      color: CONFETTI_COLORS[i % CONFETTI_COLORS.length],
      ...shape,
      vx: speed * Math.cos(angle),
      vy: speed * Math.sin(angle),
      delay: between([0, CONFETTI_MAX_DELAY_MS]),
      sway: between(SWAY),
      swayHz: between(SWAY_HZ),
      phase: between([0, 2 * Math.PI]),
      spin: between(SPIN) * (random() < 0.5 ? -1 : 1),
      rotate0: between([0, 360]),
    };
  });
}

export type ConfettiFrame = { x: number; y: number; rotate: number; opacity: number };

/**
 * Where a piece is `t` seconds into its own flight (before its delay: t < 0). Air drag slows
 * the burst and the piece settles to falling at FALL px/s. With the numbers above a piece
 * rises at most about 66px, ends about 285 to 430px below the start, and no more than about
 * 200px to either side. Hidden before it starts and after `life`; fades over the last 0.4 s.
 */
export function confettiAt(p: ConfettiPiece, t: number, life: number): ConfettiFrame {
  'worklet';
  if (t < 0 || t > life) return { x: 0, y: 0, rotate: p.rotate0, opacity: 0 };
  const slow = (1 - Math.exp(-DRAG * t)) / DRAG;
  const x = p.vx * slow + p.sway * (Math.sin(2 * Math.PI * p.swayHz * t + p.phase) - Math.sin(p.phase));
  const y = FALL * t + (p.vy - FALL) * slow;
  return { x, y, rotate: p.rotate0 + p.spin * t, opacity: Math.min(1, (life - t) / FADE_S) };
}
