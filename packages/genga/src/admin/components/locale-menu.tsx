import { Label, ListBox, Select } from '@heroui/react';
import { LOCALES, LOCALE_NAMES, isLocale } from '../../i18n';
import { adminLocale, canChooseLocale, chooseLocale, messages } from '../../i18n/admin';
import { useAdminHost } from '../host';
import en from '../../i18n/locales/en/locale-menu.json';
import fr from '../../i18n/locales/fr/locale-menu.json';

const text = messages(en, fr);

/**
 * The language menu of the admin app. The route modules render on the server and follow the
 * config, so the menu shows only in the admin app.
 */
export function LocaleMenu({ className }: { className?: string }) {
  const host = useAdminHost();
  // Without storage, the choice could not survive the reload of the page.
  if (host !== 'app' || !canChooseLocale()) return null;
  return (
    <Select
      className={className}
      value={adminLocale()}
      onChange={(key) => {
        if (isLocale(key) && key !== adminLocale()) chooseLocale(key);
      }}
    >
      <Label className="sr-only">{text()('language')}</Label>
      <Select.Trigger>
        <Select.Value />
        <Select.Indicator />
      </Select.Trigger>
      <Select.Popover>
        <ListBox>
          {LOCALES.map((locale) => (
            <ListBox.Item key={locale} id={locale} textValue={LOCALE_NAMES[locale]} lang={locale}>
              {LOCALE_NAMES[locale]}
              <ListBox.ItemIndicator />
            </ListBox.Item>
          ))}
        </ListBox>
      </Select.Popover>
    </Select>
  );
}
