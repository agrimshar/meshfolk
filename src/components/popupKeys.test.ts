import { describe, expect, it } from 'vitest';

import { createRegistry } from './popupKeys';

describe('popup Enter registry', () => {
  it('presses the filled button', () => {
    const keys = createRegistry();
    let pressed = 0;
    keys.register({ current: () => (pressed += 1) });
    expect(keys.submit()).toBe(true);
    expect(pressed).toBe(1);
  });
  it('a disabled or loading filled button: nothing', () => {
    const keys = createRegistry();
    keys.register({ current: null });
    expect(keys.submit()).toBe(false);
  });
  it('no filled button (a menu, an ink confirm): nothing', () => {
    expect(createRegistry().submit()).toBe(false);
  });
  it('after the button unmounts: nothing', () => {
    const keys = createRegistry();
    let pressed = 0;
    const leave = keys.register({ current: () => (pressed += 1) });
    leave();
    expect(keys.submit()).toBe(false);
    expect(pressed).toBe(0);
  });
  it('the newest enabled button wins', () => {
    const keys = createRegistry();
    const order: string[] = [];
    keys.register({ current: () => order.push('first') });
    keys.register({ current: () => order.push('second') });
    keys.submit();
    expect(order).toEqual(['second']);
  });
});
