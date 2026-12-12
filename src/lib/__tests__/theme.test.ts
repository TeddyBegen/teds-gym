import { describe, expect, it } from 'vitest';
import { normalizeTheme, resolveTheme, themeForTime } from '../settings';

const at = (h: number, m = 0) => new Date(2026, 11, 7, h, m);

describe('themeForTime', () => {
  it('is light by day and dark at night', () => {
    expect(themeForTime(at(0))).toBe('dark');
    expect(themeForTime(at(6, 59))).toBe('dark');
    expect(themeForTime(at(7))).toBe('light');
    expect(themeForTime(at(18, 59))).toBe('light');
    expect(themeForTime(at(19))).toBe('dark');
    expect(themeForTime(at(23, 59))).toBe('dark');
  });
});

describe('resolveTheme', () => {
  it('follows the clock on auto and honours a fixed choice', () => {
    expect(resolveTheme('auto', at(12))).toBe('light');
    expect(resolveTheme('glass', at(12))).toBe('glass');
    expect(resolveTheme('dark', at(8))).toBe('dark');
  });
});

describe('normalizeTheme', () => {
  it('maps retired themes to the nearest one', () => {
    expect(normalizeTheme('dusk')).toBe('dark');
    expect(normalizeTheme('classic')).toBe('dark');
    expect(normalizeTheme('midday')).toBe('light');
    expect(normalizeTheme('nonsense')).toBe('auto');
  });
});
