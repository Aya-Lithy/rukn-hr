import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

/*
 * The colours are read from the style sheet itself, so nobody can change one there and forget to measure it.
 * The numbers are the ones of WCAG 2.2: 4.5 for text, and 3 for the edge of a field or a mark in a chart.
 */
const css = readFileSync('src/app/globals.css', 'utf8');

type Rgb = readonly [number, number, number];
const themes = ['light', 'dark'] as const;
type Theme = (typeof themes)[number];

const parse = (hex: string): Rgb => {
  const [, r, g, b] = /^#(..)(..)(..)$/.exec(hex) ?? [];
  if (!r || !g || !b) throw new Error(`Not a colour in six digits: ${hex}`);
  return [parseInt(r, 16), parseInt(g, 16), parseInt(b, 16)];
};

function colour(name: string, theme: Theme): Rgb {
  const both = new RegExp(`--${name}: light-dark\\((#\\w{6}), (#\\w{6})\\);`).exec(css);
  const one = new RegExp(`--(?:color-)?${name}: (#\\w{6});`).exec(css);
  const found = both?.[theme === 'light' ? 1 : 2] ?? one?.[1];
  if (!found) throw new Error(`There is no colour named ${name}.`);
  return parse(found);
}

const light = (rgb: Rgb): number => {
  const [r, g, b] = rgb.map((part) => {
    const value = part / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  }) as unknown as Rgb;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

const contrast = (one: Rgb, other: Rgb): number => {
  const [dark = 0, bright = 0] = [light(one), light(other)].sort((a, b) => a - b);
  return (bright + 0.05) / (dark + 0.05);
};

const grounds = ['canvas', 'surface', 'raised', 'sunken'];
const text: [string, string[]][] = [
  ['ink', [...grounds, 'why-soft', 'wait-soft', 'late-soft']],
  ['muted', grounds],
  ['why', ['canvas', 'surface', 'raised']],
  ['late', ['surface', 'raised']],
  ['wait-ink', ['wait-soft', 'surface']],
  ['late-ink', ['late-soft', 'surface']],
];
const marks: [string, string[]][] = [
  ['control', ['canvas', 'surface', 'raised']],
  ['balance', ['canvas', 'surface']],
  ['other', ['canvas', 'surface']],
  ['good', ['surface']],
];

describe.each(themes)('colours in the %s theme', (theme) => {
  it.each(text.flatMap(([name, on]) => on.map((ground) => [name, ground] as const)))(
    '%s can be read on %s',
    (name, ground) => {
      expect(contrast(colour(name, theme), colour(ground, theme))).toBeGreaterThanOrEqual(4.5);
    },
  );

  it.each(marks.flatMap(([name, on]) => on.map((ground) => [name, ground] as const)))(
    '%s can be seen on %s',
    (name, ground) => {
      expect(contrast(colour(name, theme), colour(ground, theme))).toBeGreaterThanOrEqual(3);
    },
  );

  it('the main button can be read', () => {
    expect(contrast(colour('canvas', theme), colour('ink', theme))).toBeGreaterThanOrEqual(4.5);
  });
});

// Whatever the page looks like, the frame wears the dark theme.
describe('colours on the frame', () => {
  const frame = colour('frame', 'dark');
  it.each(['ink', 'muted', 'why'])('%s can be read', (name) => {
    expect(contrast(colour(name, 'dark'), frame)).toBeGreaterThanOrEqual(4.5);
  });
  it('a button that lies on it can be read', () => {
    const [, button = ''] = /\.frame \{\s+--surface: (#\w{6});/.exec(css) ?? [];
    expect(contrast(colour('ink', 'dark'), parse(button))).toBeGreaterThanOrEqual(4.5);
  });
  it.each(['control', 'spark', 'wait'])('%s can be seen', (name) => {
    expect(contrast(colour(name, 'dark'), frame)).toBeGreaterThanOrEqual(3);
  });
});

it('the count of waiting requests can be read', () => {
  expect(contrast(colour('on-wait', 'light'), colour('wait', 'light'))).toBeGreaterThanOrEqual(4.5);
});
