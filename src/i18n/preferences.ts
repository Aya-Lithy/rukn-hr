/** Small choices that belong to one reader. They live in cookies, so the server can already use them. */
export const DIGITS_COOKIE = 'rukn-digits';
export const THEME_COOKIE = 'rukn-theme';

export const themes = ['system', 'light', 'dark'] as const;
export type Theme = (typeof themes)[number];
export const isTheme = (value: unknown): value is Theme => themes.includes(value as Theme);
