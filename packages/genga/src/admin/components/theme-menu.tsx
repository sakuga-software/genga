import { useState } from 'react';
import { Monitor, Moon, Sun } from 'lucide-react';
import { ADMIN_THEME_COOKIE, adminThemeOf, type AdminTheme } from '../../admin-theme';
import { adminPath } from '../../client/admin-path';
import { messages } from '../../i18n/admin';
import { useAdminHost } from '../host';
import { SegmentedControl } from '../ui/segmented-control';
import en from '../../i18n/locales/en/app-shell.json';
import fr from '../../i18n/locales/fr/app-shell.json';

const text = messages(en, fr);
const ONE_YEAR = 60 * 60 * 24 * 365;

function currentTheme(): AdminTheme {
  return adminThemeOf(document.documentElement.dataset.theme);
}

/** Keeps the choice in a cookie, so the server renders the next page in this theme. */
function applyTheme(theme: AdminTheme) {
  const root = document.documentElement;
  root.classList.remove('light', 'dark');
  if (theme === 'system') {
    delete root.dataset.theme;
  } else {
    root.classList.add(theme);
    root.dataset.theme = theme;
  }
  const secure = window.location.protocol === 'https:' ? '; Secure' : '';
  const value = theme === 'system' ? '; Max-Age=0' : `; Max-Age=${ONE_YEAR}`;
  document.cookie = `${ADMIN_THEME_COOKIE}=${theme === 'system' ? '' : theme}; Path=${adminPath()}${value}; SameSite=Lax${secure}`;
}

/**
 * The theme menu of the admin app: System, Light or Dark. The route modules render their own
 * `<html>`, so the menu shows only in the admin app.
 */
export function ThemeMenu({ className }: { className?: string }) {
  const host = useAdminHost();
  const [theme, setTheme] = useState<AdminTheme>(() => (host === 'app' ? currentTheme() : 'system'));
  if (host !== 'app') return null;
  const t = text();
  return (
    <div className={className}>
      <SegmentedControl<AdminTheme>
        label={t('theme')}
        value={theme}
        onChange={(next) => {
          applyTheme(next);
          setTheme(next);
        }}
        options={[
          { id: 'system', label: t('themeSystem'), icon: <Monitor aria-hidden className="size-4" /> },
          { id: 'light', label: t('themeLight'), icon: <Sun aria-hidden className="size-4" /> },
          { id: 'dark', label: t('themeDark'), icon: <Moon aria-hidden className="size-4" /> },
        ]}
      />
    </div>
  );
}
