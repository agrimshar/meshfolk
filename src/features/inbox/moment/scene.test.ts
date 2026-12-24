import { describe, expect, it } from 'vitest';

import { emphasizedTime, facesTop, SCENE, scenePath, sceneSize, sceneThread, sceneTimes, TOUCHES } from './scene';

const middle = sceneSize.width / 2;
const ends = (d: string) => {
  const n = d.match(/-?\d+(\.\d+)?/g)!.map(Number);
  return { from: n.slice(0, 2), to: n.slice(-2), n };
};

describe('the picture of an introduction', () => {
  const thread = sceneThread('a-chat');

  it('runs through the hands above, then straight from one face to the other', () => {
    const at = (pts: number[], i: number) => pts.slice(i * 2, i * 2 + 2);
    const half = (thread.through.length / 2 - 1) / 2;
    // Behind the middle of his face, before he lifts it.
    expect(at(thread.through, half)[0]).toBeCloseTo(middle, 5);
    expect(at(thread.through, half)[1]).toBeCloseTo(SCENE.lift + SCENE.by / 2, 5);
    const ground = facesTop + SCENE.face / 2;
    for (let i = 1; i < thread.tight.length; i += 2) expect(Math.abs(thread.tight[i] - ground)).toBeLessThanOrEqual(4);
  });

  it('starts and ends under the two faces, at every step of the pull', () => {
    const centre = (x: number) => [x, facesTop + SCENE.face / 2];
    const far = ([ax, ay]: number[], [bx, by]: number[]) => Math.hypot(ax - bx, ay - by);
    for (const pulled of [0, 0.3, 0.7, 1]) {
      const { from, to } = ends(scenePath(thread, pulled, 1));
      expect(far(from, centre(SCENE.face / 2))).toBeLessThan(SCENE.face / 2);
      expect(far(to, centre(sceneSize.width - SCENE.face / 2))).toBeLessThan(SCENE.face / 2);
    }
  });

  it('touches the second face when it says so', () => {
    expect(scenePath(thread, 1, 0)).toBe('');
    const { to } = ends(scenePath(thread, 1, TOUCHES));
    expect(to[0]).toBeCloseTo(sceneSize.width - SCENE.face, 0);
  });

  it('is the same line for the same introduction, and another for another', () => {
    expect(sceneThread('a-chat')).toEqual(thread);
    const all = ['a', 'b', 'c', 'd', 'e', 'f'].map((seed) => scenePath(sceneThread(seed), 1, 1));
    expect(new Set(all).size).toBeGreaterThan(1);
  });

  it('knows when the emphasized curve is where', () => {
    expect(emphasizedTime(0)).toBeCloseTo(0, 3);
    expect(emphasizedTime(1)).toBeCloseTo(1, 3);
    // cubic-bezier(0.2, 0, 0, 1) is half way after a fifth of its time.
    expect(emphasizedTime(0.5)).toBeCloseTo(0.2, 2);
    expect(sceneTimes({ standard: 240, progress: 480, threadDraw: 900 })).toEqual({ dots: 240, pull: 840, touches: 1341 });
  });
});
