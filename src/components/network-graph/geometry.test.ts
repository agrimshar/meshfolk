import { describe, expect, it } from 'vitest';

import {
  angleDiff,
  closedCurve,
  everybodyFits,
  firstThatFits,
  getBloomLayout,
  joinMiddle,
  joinPath,
  joinPoints,
  joinSpecs,
  livePetals,
  MAX_PETALS,
  ME_RING,
  openCurve,
  petalAngles,
  PULL_LIMIT,
  softLimit,
  softLimitInverse,
  TAU,
  threadPoints,
  threadsPath,
  type BloomInput,
  type BloomLayout,
  type BloomPerson,
  type Box,
  type NodeMetrics,
} from './geometry';
import { helpLine, nodeSizes } from './sizes';

// The numbers NetworkGraph passes from the theme (avatarSizes.md, bloomName 16px line).
const node: NodeMetrics = {
  avatar: 48,
  halo: 4,
  gap: 4,
  nameHeight: 18,
  namePadX: 8,
  charWidth: 7.2,
  maxNameWidth: 96,
  meRadius: 46,
};

// What NetworkGraph passes on a screen under 360px wide: 44px faces, names one type step down (12px).
const compactNode: NodeMetrics = { ...node, avatar: 44, charWidth: 6.65 };
const nodeFor = (width: number) => (width < 360 ? compactNode : node);

const NAMES = ['Sam', 'Dev', 'Noor', 'Kai', 'Priya', 'Maya', 'Leo', 'Ana', 'Alexandria', 'Jo', 'Bartholomew', 'Lena'];
function people(n: number, prefix = 'p'): BloomPerson[] {
  return Array.from({ length: n }, (_, i) => ({ id: `${prefix}-${i}`, firstName: NAMES[i % NAMES.length] }));
}

/** Screens: small phone, iPhone SE, the 390 frame, iPhone 17 Pro, a 430 Pro Max, the 480 web column (layout.phoneColumn). */
const SCREENS = [
  { name: 'SE 1st gen', width: 320, height: 568, top: 0, bottom: 0 },
  { name: 'SE', width: 375, height: 667, top: 0, bottom: 0 },
  { name: 'frame', width: 390, height: 844, top: 0, bottom: 0 },
  { name: 'iPhone 17 Pro', width: 402, height: 874, top: 15, bottom: 0 },
  { name: 'Pro Max', width: 430, height: 932, top: 0, bottom: 0 },
  { name: 'web column', width: 480, height: 932, top: 0, bottom: 0 },
];

function input(width: number, height: number, list: BloomPerson[], extraTop = 0, extraBottom = 0): BloomInput {
  return {
    width,
    height,
    topClear: 112 + extraTop,
    bottomClear: height - 156 - extraBottom,
    people: list,
    node,
  };
}

/** Numbers in an SVG path, for comparing with the frames' paths. */
function numbers(d: string): number[] {
  return (d.match(/-?\d+(\.\d+)?/g) ?? []).map(Number);
}

function expectPathClose(actual: string, expected: string, tolerance = 0.11) {
  const a = numbers(actual);
  const e = numbers(expected);
  expect(a.length).toBe(e.length);
  a.forEach((v, i) => expect(Math.abs(v - e[i])).toBeLessThanOrEqual(tolerance));
}

function overlaps(a: Box, b: Box) {
  return a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
}

/** The points of a drawn line, and nine between each two. */
function along(pts: readonly number[]): [number, number][] {
  const out: [number, number][] = [];
  for (let i = 0; i + 3 < pts.length; i += 2) {
    for (let k = 0; k <= 9; k++) out.push([pts[i] + ((pts[i + 2] - pts[i]) * k) / 9, pts[i + 1] + ((pts[i + 3] - pts[i + 1]) * k) / 9]);
  }
  return out;
}

const inside = (b: Box, [x, y]: readonly [number, number]) => x > b.left && x < b.right && y > b.top && y < b.bottom;

describe('curves reproduce the reference drawing', () => {
  it('closed Catmull-Rom through the 8 anchors of the frame (Network.html)', () => {
    const anchors = [191.3, 405.9, 147.8, 424.4, 112.4, 395.3, 70.4, 341.7, 92.3, 284.3, 141.3, 274.5, 199.5, 308.2, 206.4, 370.1];
    expectPathClose(
      closedCurve(anchors),
      'M191.3,405.9 C181.5,415.0 160.9,426.2 147.8,424.4 C134.6,422.7 125.3,409.1 112.4,395.3 C99.5,381.5 73.7,360.2 70.4,341.7 C67.0,323.2 80.4,295.5 92.3,284.3 C104.1,273.1 123.4,270.5 141.3,274.5 C159.1,278.4 188.6,292.2 199.5,308.2 C210.3,324.1 207.8,353.8 206.4,370.1 C205.1,386.4 201.1,396.9 191.3,405.9Z',
    );
  });

  it('open Catmull-Rom through the 5 anchors of the frame (Network.html)', () => {
    expectPathClose(
      openCurve([-60, 880, 49.6, 694.2, 190.2, 406.9, 313.1, 234.1, 434.7, -36.8]),
      'M-60.0,880.0 C-41.7,849.0 7.9,773.1 49.6,694.2 C91.3,615.4 146.2,483.6 190.2,406.9 C234.1,330.2 272.4,308.1 313.1,234.1 C353.9,160.2 414.4,8.3 434.7,-36.8',
    );
  });

  it('draws the frame\'s soft shapes on the 390 by 844 frame', () => {
    const layout = getBloomLayout(input(390, 844, people(4)));
    const pine = layout.blobs[0];
    // Shift the local path back to the screen and compare with Network.html.
    const pts = numbers(pine.d).map((v, i) => (i % 2 === 0 ? v + pine.left : v + pine.top));
    const frame = numbers(
      'M277.2,460.0 C277.0,477.0 264.5,498.1 253.0,510.1 C241.5,522.1 220.4,535.9 207.9,531.9 C195.4,527.9 183.6,502.8 177.9,486.1 C172.2,469.3 168.6,447.6 173.7,431.6 C178.7,415.7 194.8,394.3 208.2,390.4 C221.5,386.5 242.4,396.6 253.9,408.2 C265.4,419.7 277.3,443.0 277.2,460.0Z',
    );
    expect(layout.scale).toBeCloseTo(1, 5);
    pts.forEach((v, i) => expect(Math.abs(v - frame[i])).toBeLessThanOrEqual(0.15));
  });
});

describe('petal directions', () => {
  it('are the same for the same people in any closeness order', () => {
    const ids = people(6).map((p) => p.id);
    const a = petalAngles(ids);
    const reversed = [...ids].reverse();
    const b = petalAngles(reversed);
    ids.forEach((id, i) => expect(b[reversed.indexOf(id)]).toBeCloseTo(a[i], 12));
  });

  it('spread around the whole bloom', () => {
    for (let n = 2; n <= MAX_PETALS; n++) {
      const angles = petalAngles(people(n, `spread${n}`).map((p) => p.id)).sort((x, y) => x - y);
      const gaps = angles.map((a, i) => angleDiff(a, angles[(i + 1) % n]) + (i === n - 1 ? 0 : 0));
      const slot = TAU / n;
      for (const g of gaps) {
        const gap = g < 0 ? g + TAU : g;
        expect(gap).toBeGreaterThan(slot * 0.65);
        expect(gap).toBeLessThan(slot * 1.35);
      }
    }
  });

  it('move each existing person by less than one slot when someone new arrives', () => {
    for (let trial = 0; trial < 40; trial++) {
      for (let n = 1; n < MAX_PETALS; n++) {
        const before = people(n, `t${trial}`).map((p) => p.id);
        const after = [`new-${trial}-${n}`, ...before];
        const a = petalAngles(before);
        const b = petalAngles(after);
        before.forEach((id, i) => {
          const moved = Math.abs(angleDiff(a[i], b[after.indexOf(id)]));
          expect(moved).toBeLessThan(TAU / n);
        });
      }
    }
  });

  it('on screen, move each existing face by less than one slot when someone new arrives', () => {
    for (const screen of SCREENS) {
      for (let trial = 0; trial < 15; trial++) {
        for (let n = 1; n < MAX_PETALS; n++) {
          const before = people(n, `s${trial}`);
          const after = [{ id: `newcomer-${trial}-${n}`, firstName: 'Jo' }, ...before];
          const a = getBloomLayout(input(screen.width, screen.height, before));
          const b = getBloomLayout(input(screen.width, screen.height, after));
          for (const p of a.petals) {
            const q = b.petals.find((x) => x.id === p.id)!;
            expect(Math.abs(angleDiff(p.angle, q.angle))).toBeLessThan(TAU / n);
          }
        }
      }
    }
  });

  it('keep everyone\'s place when the closeness order changes', () => {
    const list = people(8, 'order');
    const shuffled = [list[3], list[0], list[7], list[1], list[6], list[2], list[5], list[4]];
    const a = getBloomLayout(input(390, 844, list));
    const b = getBloomLayout(input(390, 844, shuffled));
    for (const p of a.petals) {
      const q = b.petals.find((x) => x.id === p.id)!;
      expect(q.angle).toBeCloseTo(p.angle, 9);
      expect(q.length).toBeCloseTo(p.length, 9);
    }
  });
});

describe('layout fits the screen', () => {
  for (const screen of SCREENS) {
    for (const n of [1, 2, 3, 4, 5, 6, 7, 8, 100]) {
      it(`${screen.name}: ${n} people stay clear of the chrome, of You and of each other`, () => {
        const list = people(n, `${screen.name}-${n}`);
        const l = getBloomLayout(input(screen.width, screen.height, list, screen.top, screen.bottom));
        const topClear = 112 + screen.top;
        const bottomClear = screen.height - 156 - screen.bottom;
        expect(l.petals.length).toBe(Math.min(n, MAX_PETALS));
        l.nodeBoxes.forEach((b) => {
          expect(b.left).toBeGreaterThanOrEqual(0);
          expect(b.right).toBeLessThanOrEqual(screen.width);
          expect(b.top).toBeGreaterThanOrEqual(topClear);
          expect(b.bottom).toBeLessThanOrEqual(bottomClear);
          // You: 80px disc with a 6px halo.
          const dx = Math.max(b.left - l.cx, 0, l.cx - b.right);
          const dy = Math.max(b.top - l.cy, 0, l.cy - b.bottom);
          expect(Math.hypot(dx, dy)).toBeGreaterThanOrEqual(46);
        });
        for (let i = 0; i < l.nodeBoxes.length; i++) {
          for (let j = i + 1; j < l.nodeBoxes.length; j++) {
            expect(overlaps(l.nodeBoxes[i], l.nodeBoxes[j])).toBe(false);
          }
        }
      });
    }
  }

  it('puts You at 420 of 844 on the frame', () => {
    const l = getBloomLayout(input(390, 844, people(4)));
    expect(l.cx).toBe(195);
    expect(l.cy).toBe(420);
  });
});

describe('small screens (fixes handoff F10)', () => {
  const LONG = ['Christopher', 'Bartholomew', 'Alexandria', 'Sam', 'Priya', 'Jo', 'Maya', 'Wei', 'Noor', 'Lena', 'Kai', 'Ana', 'Leo', 'Dev'];
  for (const [width, height] of [
    [320, 568],
    [375, 667],
    [390, 844],
  ] as const) {
    it(`${width} by ${height}: 7 or 8 people, any ids and long names, never touch and stay in the band`, () => {
      for (let trial = 0; trial < 150; trial++) {
        for (const n of [7, 8]) {
          const list = Array.from({ length: n }, (_, i) => ({ id: `small-${trial}-${n}-${i}`, firstName: LONG[(trial + i * 3) % LONG.length] }));
          const l = getBloomLayout({ ...input(width, height, list), node: nodeFor(width) });
          l.nodeBoxes.forEach((b) => {
            expect(b.left).toBeGreaterThanOrEqual(0);
            expect(b.right).toBeLessThanOrEqual(width);
            expect(b.top).toBeGreaterThanOrEqual(112);
            expect(b.bottom).toBeLessThanOrEqual(height - 156);
          });
          for (let i = 0; i < n; i++) {
            for (let j = i + 1; j < n; j++) expect(overlaps(l.nodeBoxes[i], l.nodeBoxes[j])).toBe(false);
          }
        }
      }
    });
  }

  it('grows the bloom with the smaller of the width and the band between the chrome', () => {
    // 390 by 844: band 576, width 390 -> 1. 375 by 667: band 399, width 375 -> 375 / 390.
    // 320 by 568: band 300 -> 300 / 390.
    expect(getBloomLayout(input(390, 844, people(4))).scale).toBeCloseTo(1, 9);
    expect(getBloomLayout(input(375, 667, people(4))).scale).toBeCloseTo(375 / 390, 9);
    expect(getBloomLayout({ ...input(320, 568, people(4)), node: compactNode }).scale).toBeCloseTo(300 / 390, 9);
  });

  it('puts You in the band between the chrome, as far down it as on the frame', () => {
    const l = getBloomLayout(input(375, 667, people(4)));
    expect(l.cy).toBeCloseTo(112 + (667 - 156 - 112) * ((420 - 112) / 576), 6);
    expect(l.cx).toBe(375 / 2);
  });
});

describe('pull', () => {
  it('follows the finger near the face and never passes the soft limit', () => {
    const [x0] = softLimit(5, 0, PULL_LIMIT);
    expect(x0).toBeCloseTo(5, 1);
    let last = 0;
    for (let d = 1; d < 2000; d += 7) {
      const [x, y] = softLimit(d * 0.6, d * 0.8, PULL_LIMIT);
      const m = Math.hypot(x, y);
      expect(m).toBeLessThanOrEqual(PULL_LIMIT);
      expect(m).toBeGreaterThanOrEqual(last - 1e-9);
      expect(y / x).toBeCloseTo(0.8 / 0.6, 9);
      last = m;
    }
  });

  it('inverts, so a caught petal continues from where it is', () => {
    const [x, y] = softLimit(70, -40, PULL_LIMIT);
    const [rx, ry] = softLimitInverse(x, y, PULL_LIMIT);
    expect(rx).toBeCloseTo(70, 6);
    expect(ry).toBeCloseTo(-40, 6);
  });

  it('moves the face by the pull, and nobody else', () => {
    const l = getBloomLayout(input(390, 844, people(4)));
    const rest = livePetals(l, 0, []);
    const pulled = livePetals(l, 0, [60, -30, 0, 0, 0, 0, 0, 0]);
    expect(pulled[0] - rest[0]).toBeCloseTo(60, 9);
    expect(pulled[1] - rest[1]).toBeCloseTo(-30, 9);
    expect(pulled.slice(2)).toEqual(rest.slice(2));
  });
});

describe('pulling You (fixes handoff F9)', () => {
  it('moves the heart and keeps every face where it is', () => {
    const l = getBloomLayout(input(390, 844, people(5)));
    const rest = livePetals(l, 0, []);
    const pulled = livePetals(l, 0, [], 40, -25);
    const k = l.petals.length * 2;
    expect(pulled.slice(k)).toEqual([40, -25]);
    expect(rest.slice(k)).toEqual([0, 0]);
    for (let p = 0; p < l.petals.length; p++) {
      // A face is where You are and its way from there: the same before and after.
      expect(pulled[k] + pulled[p * 2]).toBeCloseTo(rest[p * 2], 9);
      expect(pulled[k + 1] + pulled[p * 2 + 1]).toBeCloseTo(rest[p * 2 + 1], 9);
    }
  });
});

describe('the thread from You to each person', () => {
  type Live = readonly number[];
  const heart = (l: BloomLayout, live: Live) => [l.cx + live[l.petals.length * 2], l.cy + live[l.petals.length * 2 + 1]];
  /** The middle of the face: the name under it is not what a thread is tied to. */
  const face = (l: BloomLayout, live: Live, p: number) => {
    const [x, y] = heart(l, live);
    return [x + live[p * 2], y + live[p * 2 + 1] - l.lift];
  };
  const far = (pts: number[], k: number, [x, y]: number[]) => Math.hypot(pts.at(k)! - x, pts.at(k + 1 || pts.length - 1)! - y);
  /** How far it strays from the straight way between its two ends, at most. */
  const strays = (pts: number[]) => {
    const [ax, ay, bx, by] = [pts[0], pts[1], pts.at(-2)!, pts.at(-1)!];
    let most = 0;
    for (let i = 0; i < pts.length; i += 2) {
      most = Math.max(most, Math.abs((bx - ax) * (pts[i + 1] - ay) - (by - ay) * (pts[i] - ax)) / Math.hypot(bx - ax, by - ay));
    }
    return most;
  };

  it('runs from the ring round You to the ring of the face, at rest and while either is pulled', () => {
    for (const s of SCREENS) {
      for (const n of [1, 4, 8]) {
        const l = getBloomLayout(input(s.width, s.height, people(n, `t${n}`)));
        for (const live of [livePetals(l, 0, []), livePetals(l, 7, [50, 30]), livePetals(l, 0, [], 20, -15)]) {
          for (let p = 0; p < n; p++) {
            const pts = threadPoints(l, p, live);
            if (pts.length === 0) continue; // pulled onto You
            expect(Math.hypot(pts[0] - heart(l, live)[0], pts[1] - heart(l, live)[1])).toBeCloseTo(ME_RING, 0);
            expect(far(pts, -2, face(l, live, p))).toBeCloseTo(l.ring, 0);
          }
        }
      }
    }
  });

  it('hangs loose, but never far from its way, and runs straight when the face is pulled out', () => {
    const l = getBloomLayout(input(390, 844, people(8)));
    const loose = l.petals.map((_, p) => strays(threadPoints(l, p, livePetals(l, 0, []))));
    expect(Math.max(...loose)).toBeGreaterThan(1.5);
    const { angle } = l.petals[0];
    const pulled = livePetals(l, 0, [Math.cos(angle) * 100, Math.sin(angle) * 100]);
    expect(strays(threadPoints(l, 0, pulled))).toBeLessThan(1);
  });

  it('goes round the faces it does not lead to', () => {
    let runs = 0;
    let behind = 0;
    for (const s of SCREENS) {
      for (let k = 0; k < 25; k++) {
        const l = getBloomLayout({ ...input(s.width, s.height, people(8, `round${k}`)), node: nodeFor(s.width) });
        const live = livePetals(l, 0, []);
        for (let p = 0; p < 8; p++) {
          runs += 1;
          if (along(threadPoints(l, p, live)).some((at) => l.nodeBoxes.some((b, i) => i !== p && inside(b, at)))) behind += 1;
        }
      }
    }
    expect(behind / runs).toBeLessThan(0.01);
  });

  it('is drawn from You on', () => {
    const l = getBloomLayout(input(390, 844, people(1)));
    const live = livePetals(l, 0, []);
    expect(threadPoints(l, 0, live, 0)).toEqual([]);
    const [half, whole] = [threadPoints(l, 0, live, 0.5), threadPoints(l, 0, live)];
    expect(half.slice(0, 4)).toEqual(whole.slice(0, 4));
    expect(far(half, -2, [l.cx, l.cy])).toBeLessThan(far(whole, -2, [l.cx, l.cy]) - 15);
  });

  it('one path holds them all', () => {
    const l = getBloomLayout(input(390, 844, people(8)));
    expect(threadsPath(l, livePetals(l, 0, [])).split('M').length - 1).toBe(8);
    expect(threadsPath(l, livePetals(l, 0, []), (p) => (p === 3 ? 0 : 1)).split('M').length - 1).toBe(7);
  });
});

describe('edge cases', () => {
  it('draws no thread for nobody, without crashing', () => {
    const l = getBloomLayout(input(390, 844, []));
    expect(l.petals).toEqual([]);
    expect(threadsPath(l, livePetals(l, 0, []))).toBe('');
  });

  it('puts one person where the empty place was, whoever it is', () => {
    const at = (id: string) => getBloomLayout(input(390, 844, [{ id, firstName: 'Jo' }])).petals[0];
    expect(at('sam').angle).toBe(at('place').angle);
    expect(at('sam').length).toBeCloseTo(at('place').length, 6);
  });

  it('ignores a repeated id', () => {
    const l = getBloomLayout(input(390, 844, [...people(3), { id: 'p-0', firstName: 'Sam' }]));
    expect(l.petals).toHaveLength(3);
  });

  it('survives a container smaller than the chrome', () => {
    const l = getBloomLayout(input(200, 240, people(8)));
    expect(l.petals).toHaveLength(8);
    l.petals.forEach((p) => expect(Number.isFinite(p.length)).toBe(true));
  });

  it('returns the cached layout for the same people and screen', () => {
    const a = getBloomLayout(input(390, 844, people(5, 'cache')));
    const b = getBloomLayout(input(390, 844, people(5, 'cache')));
    expect(b).toBe(a);
  });
});

describe('joins: the thread between two people I introduced', () => {
  const l = getBloomLayout(input(390, 844, people(8)));
  const rest = livePetals(l, 0, []);
  const tip = (i: number, live = rest) => [l.cx + live[i * 2], l.cy + live[i * 2 + 1] - l.lift];
  const ends = (d: string) => {
    const n = numbers(d);
    return [n.slice(0, 2), n.slice(-2)];
  };
  const near = (a: number[], b: number[]) => Math.hypot(a[0] - b[0], a[1] - b[1]);

  it('joins two petals, and leaves out a pair with somebody who has no place', () => {
    expect(joinSpecs(l, [{ a: 'p-0', b: 'p-5' }, { a: 'p-1', b: 'somebody else' }])).toMatchObject([{ a: 0, b: 5 }]);
  });

  it('runs from one face to the other, clear of You, whichever two they are', () => {
    for (let i = 0; i < 8; i++) {
      for (let j = 0; j < 8; j++) {
        if (i === j) continue;
        const [join] = joinSpecs(l, [{ a: `p-${i}`, b: `p-${j}` }]);
        const d = joinPath(l, join, rest);
        const [from, to] = ends(d);
        expect(near(from, tip(i))).toBeLessThan(0.2);
        expect(near(to, tip(j))).toBeLessThan(0.2);
        const n = numbers(d);
        for (let k = 0; k < n.length; k += 2) expect(Math.hypot(n[k] - l.cx, n[k + 1] - l.cy)).toBeGreaterThan(46);
      }
    }
  });

  it('is drawn from the first face on, and follows a face that is pulled', () => {
    const [join] = joinSpecs(l, [{ a: 'p-0', b: 'p-3' }]);
    expect(joinPath(l, join, rest, 0)).toBe('');
    const [from, half] = ends(joinPath(l, join, rest, 0.5));
    expect(near(from, tip(0))).toBeLessThan(0.2);
    expect(near(half, tip(3))).toBeGreaterThan(20);
    const pull = new Array<number>(16).fill(0);
    pull[6] = 60;
    pull[7] = -40;
    const live = livePetals(l, 0, pull);
    const [, to] = ends(joinPath(l, join, live));
    expect(near(to, tip(3, live))).toBeLessThan(0.2);
  });

  it.each(SCREENS)('goes round everybody who is not part of it on $name, and stays on the map', (s) => {
    let runs = 0;
    let behind = 0;
    for (let k = 0; k < 12; k++) {
      const map = getBloomLayout({ ...input(s.width, s.height, people(8, `join${k}`), s.top, s.bottom), node: nodeFor(s.width) });
      const live = livePetals(map, 0, []);
      for (let i = 0; i < 8; i++) {
        for (let j = i + 1; j < 8; j++) {
          const [join] = joinSpecs(map, [{ a: map.petals[i].id, b: map.petals[j].id }]);
          const pts = along(joinPoints(map, join, live));
          runs += 1;
          if (pts.some((at) => map.nodeBoxes.some((b, p) => p !== i && p !== j && inside(b, at)))) behind += 1;
          expect(pts.every(([x]) => x > 0 && x < s.width)).toBe(true);
        }
      }
    }
    // On the smallest screen a few pairs have no way that is free of everybody.
    expect(behind / runs).toBeLessThan(s.width < 360 ? 0.05 : 0.01);
  });

  it('is pressed on it, off You and off every face', () => {
    for (let i = 0; i < 8; i++) {
      for (let j = i + 1; j < 8; j++) {
        const [join] = joinSpecs(l, [{ a: `p-${i}`, b: `p-${j}` }]);
        const at = joinMiddle(l, join);
        expect(Math.min(...along(joinPoints(l, join, rest)).map(([x, y]) => Math.hypot(x - at.x, y - at.y)))).toBeLessThan(4);
        expect(Math.hypot(at.x - l.cx, at.y - l.cy)).toBeGreaterThan(ME_RING);
        expect(l.nodeBoxes.some((b) => inside(b, [at.x, at.y]))).toBe(false);
      }
    }
  });
});

describe('sizes: the first in which everybody fits', () => {
  const faces = { chain: 64, md: 48, bloomSm: 44, me: 80 };
  const line = (scale: number) => ({ bloomName: 16 * Math.min(scale, 1.3), captionStrong: 16 * scale, caption: 16 * scale });
  const sizesFor = (count: number, width: number, scale = 1) => nodeSizes({ people: count, width, line: line(scale), faces, gap: 4, padX: 8 });
  const HELPS = [['Product design', 'Branding'], ['Backend', 'Postgres'], undefined];
  const place = (s: { width: number; height: number }, list: BloomPerson[], top: number, bottom: number, scale = 1) => {
    const input = { width: s.width, height: s.height, topClear: top, bottomClear: s.height - bottom, people: list };
    const { layout, node: size } = firstThatFits(input, sizesFor(list.length, s.width, scale));
    return { size, fits: everybodyFits(layout, { ...input, node: size }) };
  };

  it.each(SCREENS)('one to three people are all in the picture on $name, with what they can help with', (s) => {
    for (let n = 1; n <= 3; n++) {
      for (let k = 0; k < 20; k++) {
        const list = people(n, `k${k}`).map((p, i) => ({ ...p, helps: HELPS[i] }));
        const { size, fits } = place(s, list, 112 + s.top, 156 + s.bottom);
        expect(fits).toBe(true);
        expect(size.lines).toBeGreaterThan(0);
      }
    }
  });

  it.each(SCREENS.filter((s) => s.height > 800))('with the next step under the search bar everybody still fits on $name', (s) => {
    for (const n of [1, 2, 3, 5, 8, 30]) {
      for (let k = 0; k < 20; k++) {
        const list = people(n, `k${k}`).map((p, i) => (n <= 3 ? { ...p, helps: HELPS[i] } : p));
        expect(place(s, list, 252 + s.top, 156 + s.bottom)).toMatchObject({ fits: true });
      }
    }
  });

  it('leaves the least close out where not everybody fits, never on top of one another', () => {
    for (let n = 4; n <= 12; n++) {
      const list = people(n, `large${n}`);
      const input = { width: 320, height: 568, topClear: 136, bottomClear: 364, people: list };
      const { layout, node: size } = firstThatFits(input, sizesFor(n, 320, 2));
      expect(everybodyFits(layout, { ...input, node: size })).toBe(true);
      expect(layout.petals.length).toBeGreaterThanOrEqual(2);
      expect(layout.petals.map((p) => p.id).sort()).toEqual(list.slice(0, layout.petals.length).map((p) => p.id).sort());
    }
  });

  it('on a phone on its side nobody stands under the search bar or the row', () => {
    for (const n of [1, 2, 4, 8]) {
      for (let k = 0; k < 20; k++) expect(place({ width: 480, height: 390 }, people(n, `side${k}`), 112, 164).fits).toBe(true);
    }
  });

  it('shows both things a person can help with, or the first alone: never one cut off', () => {
    const helps = ['Product design', 'Branding'];
    const both = { lines: 2, lineCharWidth: 6.3, maxNameWidth: 144, namePadX: 8 } as const;
    expect(helpLine(helps, both)).toBe('Product design, Branding');
    expect(helpLine(helps, { ...both, lineCharWidth: 12.6 })).toBe('Product design');
    expect(helpLine(helps, { ...both, lines: 1 })).toBe('Product design');
    expect(helpLine(helps, { ...both, lines: 0 })).toBeUndefined();
    expect(helpLine([], both)).toBeUndefined();
  });

  it('larger text gives up words before it lets anyone touch', () => {
    const list = people(3).map((p, i) => ({ ...p, helps: HELPS[i] }));
    const { size } = place({ width: 320, height: 568 }, list, 152, 190, 2);
    expect(size.lines).toBeLessThan(2);
  });
});
