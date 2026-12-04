/** The cookie that keeps the theme that the person chose for the admin. */
export const ADMIN_THEME_COOKIE = 'genga-admin-theme';

/** `system` follows `prefers-color-scheme`. The cookie holds only `light` or `dark`. */
export type AdminTheme = 'system' | 'light' | 'dark';

export const ADMIN_THEMES: readonly AdminTheme[] = ['system', 'light', 'dark'];

/** The theme in the value of the cookie. A missing or unknown value gives `system`. */
export function adminThemeOf(value: string | null | undefined): AdminTheme {
  return value === 'light' || value === 'dark' ? value : 'system';
}

/** The attributes of `<html>` for a theme. The page sets none for `system`, so the CSS follows the system. */
export function adminThemeAttributes(theme: AdminTheme): string {
  return theme === 'system' ? '' : ` class="${theme}" data-theme="${theme}"`;
}
