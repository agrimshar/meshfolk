import { describe, expect, it } from 'vitest';

import { signScenes } from './signScenes';

describe('the pictures after a bump', () => {
  it('the same twenty in the same order, for ever: two versions of the app must agree', () => {
    expect(signScenes.map((scene) => scene.name)).toEqual([
      'a teapot', 'an umbrella', 'a cactus', 'a snail', 'a sailing boat',
      'a kite', 'a mushroom', 'a fish', 'a house', 'a moon',
      'a bicycle', 'a cat', 'a key', 'an ice cream', 'a butterfly',
      'a guitar', 'an alarm clock', 'mountains', 'a crown', 'a lighthouse',
    ]);
  });
  it('told apart without colour: no two share their outline', () => {
    const outlines = signScenes.map((scene) => scene.parts.map((part) => part.d).join(''));
    expect(new Set(outlines).size).toBe(signScenes.length);
  });
});
