import { describe, expect, it } from 'vitest';
import { resolveTheme, themeForTime } from '../settings';

const at = (h: number, m = 0) => new Date(2026, 11, 7, h, m);

describe('themeForTime', () => {
  it('follows the sky through the day', () => {
    expect(themeForTime(at(0))).toBe('dusk');
    expect(themeForTime(at(4, 59))).toBe('dusk');
    expect(themeForTime(at(5))).toBe('dawn');
    expect(themeForTime(at(7))).toBe('sunrise');
    expect(themeForTime(at(9, 59))).toBe('sunrise');
    expect(themeForTime(at(10))).toBe('midday');
    expect(themeForTime(at(16))).toBe('sunset');
    expect(themeForTime(at(19))).toBe('dusk');
    expect(themeForTime(at(23, 59))).toBe('dusk');
  });

  it('only auto depends on the time', () => {
    expect(resolveTheme('auto', at(12))).toBe('midday');
    expect(resolveTheme('classic', at(12))).toBe('classic');
    expect(resolveTheme('sunset', at(8))).toBe('sunset');
  });
});
