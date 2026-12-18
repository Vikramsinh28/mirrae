/** Ready-made looks for a merchant's store page. A custom accent or background is made readable automatically. */

export interface ThemeColors {
  label: string;
  bg: string;
  surface: string;
  ink: string;
  accent: string;
  /** Second colour, used for blobs, stickers and the marquee. Never behind small text. */
  pop: string;
}

export const THEMES = {
  bubblegum: { label: 'Bubblegum', bg: '#ffe4f1', surface: '#ffffff', ink: '#2a0a1f', accent: '#d6006c', pop: '#8b5cf6' },
  midnight: { label: 'Midnight', bg: '#0c0a14', surface: '#181527', ink: '#f6f3ff', accent: '#a78bfa', pop: '#22d3ee' },
  matcha: { label: 'Matcha', bg: '#eef5dc', surface: '#fbfff0', ink: '#14240f', accent: '#2f6b1f', pop: '#c8f04a' },
  sunset: { label: 'Sunset', bg: '#fff1e6', surface: '#ffffff', ink: '#33150a', accent: '#c2410c', pop: '#f43f9e' },
  y2k: { label: 'Y2K', bg: '#dbeafe', surface: '#ffffff', ink: '#0b1550', accent: '#2b2bd9', pop: '#ff5ad0' },
  mono: { label: 'Mono', bg: '#f4f4f2', surface: '#ffffff', ink: '#101010', accent: '#101010', pop: '#d4ff3f' },
} as const satisfies Record<string, ThemeColors>;

export type ThemeName = keyof typeof THEMES;

export const THEME_NAMES = Object.keys(THEMES) as [ThemeName, ...ThemeName[]];

const DARK_TEXT = '#000000';
const LIGHT_TEXT = '#ffffff';

function channel(value: number): number {
  const ratio = value / 255;
  return ratio <= 0.03928 ? ratio / 12.92 : ((ratio + 0.055) / 1.055) ** 2.4;
}

function luminance(hex: string): number {
  const full = hex.length === 4 ? `#${[...hex.slice(1)].map(c => c + c).join('')}` : hex;
  const [r, g, b] = [1, 3, 5].map(at => channel(parseInt(full.slice(at, at + 2), 16)));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrastRatio(first: string, second: string): number {
  const [light, dark] = [luminance(first), luminance(second)].sort((a, b) => b - a);
  return (light + 0.05) / (dark + 0.05);
}

/** Black or white, whichever is easier to read on this colour (one of the two always reaches 4.5:1). */
export const readableOn = (hex: string): string =>
  contrastRatio(hex, DARK_TEXT) >= contrastRatio(hex, LIGHT_TEXT) ? DARK_TEXT : LIGHT_TEXT;

export interface ResolvedTheme extends Omit<ThemeColors, 'label'> {
  onAccent: string;
  onPop: string;
}

export function resolveTheme(choice: { theme: ThemeName; accent: string | null; background: string | null }): ResolvedTheme {
  const { label: _label, ...preset } = THEMES[choice.theme];
  const accent = choice.accent ?? preset.accent;
  // A custom background brings its own text colour; the cards then match the background.
  const custom = choice.background ? { bg: choice.background, surface: choice.background, ink: readableOn(choice.background) } : {};

  return { ...preset, ...custom, accent, onAccent: readableOn(accent), onPop: readableOn(preset.pop) };
}
