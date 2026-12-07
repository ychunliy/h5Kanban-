export const languages = [
  { code: 'zh-CN', label: '中文' }, { code: 'en', label: 'English' },
  { code: 'fr', label: 'Français' }, { code: 'it', label: 'Italiano' },
  { code: 'de', label: 'Deutsch' }, { code: 'es', label: 'Español' },
  { code: 'ja', label: '日本語' },
] as const;
export type Locale = typeof languages[number]['code'];
export function normalizeLocale(value: string | null | undefined): Locale | undefined {
  const language = value?.trim().toLowerCase().split(/[-_]/)[0];
  return language === 'zh' ? 'zh-CN' : languages.find(item => item.code === language)?.code;
}
export function detectLocale(preferences: readonly string[]): Locale {
  for (const preference of preferences) {
    const match = normalizeLocale(preference);
    if (match) return match;
  }
  return 'en';
}
export function initialLocale(): Locale {
  return detectLocale(navigator.languages?.length ? navigator.languages : [navigator.language]);
}
