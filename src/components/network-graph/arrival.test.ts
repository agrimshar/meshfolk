import { describe, expect, it } from 'vitest';

import { AT_ONCE, endsAt, faceAt, glideBetween, glidedAt, isTied, landedAt, landsAt, looseThread, PLACE, placeAt, type ArrivalTimes, type Glide } from './arrival';
import { getBloomLayout, livePetals, type BloomPerson, type NodeMetrics } from './geometry';

const node: NodeMetrics = { avatar: 48, halo: 4, gap: 4, nameHeight: 18, namePadX: 8, charWidth: 7.2, maxNameWidth: 96, meRadius: 46 };
const times: ArrivalTimes = { glide: 480, lead: { moves: 360, still: 240 }, draw: 700, stagger: 160, pop: 420, name: 200, settle: 240, reduced: 120 };
const map = (names: string[], band = { top: 112, bottom: 688 }) => {
  const people: BloomPerson[] = names.map((n) => ({ id: n, firstName: n }));
  return { layout: getBloomLayout({ width: 390, height: 844, topClear: band.top, bottomClear: band.bottom, people, node }), node };
};
/** Where a face stands at a moment of the arrival. */
const face = (fit: ReturnType<typeof map>, glide: Glide, id: string, t: number) => {
  const { layout } = fit;
  const live = livePetals({ ...layout, glide }, 0, [], 0, 0, glidedAt(glide, t));
  const [p, k] = [layout.petals.findIndex((q) => q.id === id), layout.petals.length * 2];
  return [layout.cx + live[k] + live[p * 2], layout.cy + live[k + 1] + live[p * 2 + 1]];
};
const tip = ({ layout }: ReturnType<typeof map>, id: string) => {
  const live = livePetals(layout, 0, []);
  const p = layout.petals.findIndex((q) => q.id === id);
  return [layout.cx + live[p * 2], layout.cy + live[p * 2 + 1]];
};
const close = (a: number[], b: number[]) => a.forEach((v, i) => expect(v).toBeCloseTo(b[i], 1));

describe('somebody comes to a map with people on it', () => {
  const before = map(['Sam', 'Dev', 'Kai']);
  const after = map(['Priya', 'Sam', 'Dev', 'Kai']);
  const glide = glideBetween(before, after, ['Priya'], times, false);

  it('everybody else starts where they stood and ends in their new place', () => {
    for (const id of ['Sam', 'Dev', 'Kai']) {
      close(face(after, glide, id, 0), tip(before, id));
      close(face(after, glide, id, times.glide), tip(after, id));
    }
  });

  it('the place shows first, the thread runs to it, and the face lands as it arrives', () => {
    const lands = landsAt(glide, 0);
    expect(lands).toBe(360 + 700);
    expect(placeAt(glide, 0, 0)).toBe(0);
    expect(placeAt(glide, 0, times.name)).toBe(1);
    expect(looseThread(glide, 0, 360)).toEqual({ part: 0, ink: 1 });
    expect(looseThread(glide, 0, lands)).toEqual({ part: 1, ink: 1 });
    const p = after.layout.petals.findIndex((q) => q.id === 'Priya');
    expect(faceAt(glide, p, lands - 1)).toMatchObject({ opacity: 0, name: 0 });
    expect(isTied(glide, p, lands - 1)).toBe(false);
    expect(isTied(glide, p, lands)).toBe(true);
    // It springs over its size once, and stands.
    const sizes = Array.from({ length: 43 }, (_, i) => faceAt(glide, p, lands + i * 10).scale);
    expect(sizes[0]).toBeCloseTo(0.6, 5);
    expect(Math.max(...sizes)).toBeGreaterThan(1.02);
    expect(Math.max(...sizes)).toBeLessThan(1.12);
    expect(faceAt(glide, p, endsAt(glide))).toEqual({ opacity: 1, scale: 1, name: 1 });
    expect(placeAt(glide, 0, endsAt(glide))).toBe(0);
    expect(looseThread(glide, 0, endsAt(glide)).ink).toBe(0);
  });

  it('nobody is touched in the picture without an arrival', () => {
    expect(glidedAt(undefined, 0)).toBe(1);
    expect(faceAt(undefined, 0, 0)).toEqual({ opacity: 1, scale: 1, name: 1 });
    expect(isTied(undefined, 0, 0)).toBe(true);
  });
});

it('the first person lands in the empty place, whose thread hangs there already', () => {
  const before = map([PLACE], { top: 40, bottom: 500 });
  const after = map(['Sam']);
  const glide = glideBetween(before, after, ['Sam'], times, false);
  expect(glide.hangs).toBe(true);
  close(face(after, glide, 'Sam', 0), tip(before, PLACE));
  close(face(after, glide, 'Sam', times.glide), tip(after, 'Sam'));
  expect(looseThread(glide, 0, 0)).toEqual({ part: 1, ink: 1 });
  expect(placeAt(glide, 0, 0)).toBe(1);
  expect(landsAt(glide, 0)).toBe(times.glide);
});

it('three land one after the other, and the rest are there with the third', () => {
  const ids = ['Priya', 'Leo', 'Maya', 'Ana', 'Noor'];
  const glide = glideBetween(map(['Sam']), map([...ids, 'Sam']), ids, times, false);
  const lands = ids.map((_, i) => landsAt(glide, i));
  expect(lands.map((t) => t - lands[0])).toEqual([0, 160, 320, 320, 320]);
  expect(landedAt(glide)).toBe(lands[AT_ONCE - 1]);
  expect(placeAt(glide, 3, times.name)).toBe(0);
});

it('somebody without a place among the closest is left out, and does not hold up the others', () => {
  const glide = glideBetween(map(['Sam']), map(['Priya', 'Sam']), ['Omar', 'Priya'], times, false);
  expect(glide.landing.filter((order) => order >= 0)).toEqual([0]);
  expect(glide.ids[glide.landing.indexOf(0)]).toBe('Priya');
});

it('with Reduce Motion everybody stands where they belong, and the new face fades in', () => {
  const after = map(['Priya', 'Sam']);
  const glide = glideBetween(map(['Sam']), after, ['Priya'], times, true);
  close(face(after, glide, 'Sam', 0), tip(after, 'Sam'));
  const p = after.layout.petals.findIndex((q) => q.id === 'Priya');
  expect(faceAt(glide, p, 0)).toMatchObject({ opacity: 0, scale: 1 });
  expect(faceAt(glide, p, times.reduced)).toMatchObject({ opacity: 1, scale: 1 });
  expect(placeAt(glide, 0, 60)).toBe(0);
  expect(looseThread(glide, 0, 60)).toEqual({ part: 0, ink: 0 });
  expect(landedAt(glide)).toBe(times.reduced);
});
