import { describe, expect, it } from 'vitest';

import {
  angleDiff,
  closedCurve,
  edgesPath,
  getBloomLayout,
  lineCountFor,
  livePetals,
  MAX_PETALS,
  openCurve,
  petalAngles,
  PULL_LIMIT,
  ribbonLineCount,
  softLimit,
  softLimitInverse,
  TAU,
  threadLoopPoints,
  type BloomInput,
  type BloomPerson,
  type Box,
  type NodeMetrics,
} from './geometry';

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

describe('curves reproduce the reference drawing', () => {
  it('closed Catmull-Rom through the 8 anchors of Sam\'s petal edge (Network.html)', () => {
    const anchors = [191.3, 405.9, 147.8, 424.4, 112.4, 395.3, 70.4, 341.7, 92.3, 284.3, 141.3, 274.5, 199.5, 308.2, 206.4, 370.1];
    expectPathClose(
      closedCurve(anchors),
      'M191.3,405.9 C181.5,415.0 160.9,426.2 147.8,424.4 C134.6,422.7 125.3,409.1 112.4,395.3 C99.5,381.5 73.7,360.2 70.4,341.7 C67.0,323.2 80.4,295.5 92.3,284.3 C104.1,273.1 123.4,270.5 141.3,274.5 C159.1,278.4 188.6,292.2 199.5,308.2 C210.3,324.1 207.8,353.8 206.4,370.1 C205.1,386.4 201.1,396.9 191.3,405.9Z',
    );
  });

  it('open Catmull-Rom through the 5 anchors of the first hairline (Network.html)', () => {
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

describe('line budget', () => {
  it('counts edges, contours, hairlines and the thread', () => {
    expect(lineCountFor(0)).toBe(13);
    expect(lineCountFor(1)).toBe(1 + 3 + 12 + 1);
    expect(lineCountFor(4)).toBe(4 + 12 + 12 + 1);
    expect(lineCountFor(8)).toBe(8 + 16 + 12 + 1);
    expect(lineCountFor(100)).toBe(8 + 16 + 24 + 1);
    expect(lineCountFor(5000)).toBe(49);
    for (let n = 0; n <= 400; n++) expect(lineCountFor(n)).toBeLessThanOrEqual(50);
  });

  it('draws 12 hairlines up to 8 people and 24 after, never more than 300', () => {
    expect(ribbonLineCount(0)).toBe(12);
    expect(ribbonLineCount(8)).toBe(12);
    expect(ribbonLineCount(9)).toBe(24);
    expect(ribbonLineCount(100000)).toBeLessThanOrEqual(300);
    const l = getBloomLayout(input(390, 844, people(100)));
    expect(l.ribbonLines).toBe(24);
    expect(l.ribbonPath.split('M').length - 1).toBe(24);
    expect(l.lineCount).toBe(49);
  });

  it('matches the drawn path count', () => {
    const l = getBloomLayout(input(390, 844, people(8)));
    const live = livePetals(l.petals, 0, []);
    expect(edgesPath(l, live).split('M').length - 1).toBe(8);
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

  it('moves the face by the pull and keeps the petal rooted at You', () => {
    const l = getBloomLayout(input(390, 844, people(4)));
    const rest = livePetals(l.petals, 0, []);
    const pulled = livePetals(l.petals, 0, [60, -30, 0, 0, 0, 0, 0, 0]);
    expect(pulled[0] - rest[0]).toBeCloseTo(60, 9);
    expect(pulled[1] - rest[1]).toBeCloseTo(-30, 9);
    // Untouched petals stay put.
    expect(pulled.slice(4)).toEqual(rest.slice(4));
    // The base anchor stays near You (under the 80px avatar).
    const d = edgesPath(l, pulled);
    const [bx, by] = numbers(d);
    expect(Math.hypot(bx - l.cx, by - l.cy)).toBeLessThan(40);
  });

  it('makes a stretched petal thinner', () => {
    const l = getBloomLayout(input(390, 844, people(1)));
    const rest = livePetals(l.petals, 0, []);
    const a = l.petals[0].angle;
    const pulled = livePetals(l.petals, 0, [Math.cos(a) * 100, Math.sin(a) * 100]);
    expect(Math.hypot(pulled[2], pulled[3])).toBeLessThan(Math.hypot(rest[2], rest[3]));
  });
});

describe('pulling You (fixes handoff F9)', () => {
  it('moves the heart and keeps every face where it is', () => {
    const l = getBloomLayout(input(390, 844, people(5)));
    const rest = livePetals(l.petals, 0, []);
    const pulled = livePetals(l.petals, 0, [], 40, -25);
    const k = l.petals.length * 4;
    expect(pulled[k]).toBe(40);
    expect(pulled[k + 1]).toBe(-25);
    expect(rest[k]).toBe(0);
    for (let p = 0; p < l.petals.length; p++) {
      // Face = heart + axis: the same before and after.
      expect(l.cx + pulled[k] + pulled[p * 4]).toBeCloseTo(l.cx + rest[p * 4], 9);
      expect(l.cy + pulled[k + 1] + pulled[p * 4 + 1]).toBeCloseTo(l.cy + rest[p * 4 + 1], 9);
    }
    // The petals start from the moved heart.
    const [bx, by] = numbers(edgesPath(l, pulled));
    expect(Math.hypot(bx - (l.cx + 40), by - (l.cy - 25))).toBeLessThan(40);
  });

  it('keeps the thread in one piece: the live part starts and ends where the static part stops', () => {
    for (const n of [0, 1, 4, 8]) {
      const l = getBloomLayout(input(390, 844, people(n, `thread${n}`)));
      const pts = threadLoopPoints(l, livePetals(l.petals, 0, [], 30, 30));
      expect(pts.slice(0, 2)).toEqual(l.threadPrev);
      expect(pts.slice(-2)).toEqual(l.threadNext);
      const ends = numbers(l.threadEndsPath);
      // The lead-in stops at threadPrev; the lead-out starts at threadNext.
      expect(l.threadEndsPath.split('M').length - 1).toBe(2);
      expect(ends).toContain(Math.round(l.threadPrev[0] * 10) / 10);
      expect(ends).toContain(Math.round(l.threadNext[1] * 10) / 10);
    }
  });
});

describe('edge cases', () => {
  it('draws nothing for nobody, without crashing', () => {
    const l = getBloomLayout(input(390, 844, []));
    expect(l.petals).toEqual([]);
    expect(l.loopOrder).toEqual([]);
    expect(l.threadEndsPath.startsWith('M')).toBe(true);
    expect(edgesPath(l, [])).toBe('');
  });

  it('draws one petal for one person, and the thread loops through it', () => {
    const l = getBloomLayout(input(390, 844, people(1)));
    expect(l.petals).toHaveLength(1);
    // From the static thread's end, through You, 3 points in the petal, back through You, to the other end.
    expect(threadLoopPoints(l, livePetals(l.petals, 0, []))).toHaveLength(2 + 2 + 6 + 2 + 2);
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

  it('keeps the thread ends off-screen', () => {
    for (const s of SCREENS) {
      const l = getBloomLayout(input(s.width, s.height, people(4)));
      const nums = numbers(l.threadEndsPath);
      // First point: in from the left; last point: out over the top.
      expect(nums[0]).toBeLessThan(0);
      expect(nums[nums.length - 1]).toBeLessThan(0);
    }
  });
});
