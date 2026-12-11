export const ADDON_ID = "angular-i18n-tools/storybook-addon";
export const LOCALE_GLOBAL = "locale";

// Value of Storybook's GLOBALS_UPDATED channel event. Storybook only exports the
// constant from storybook/internal/core-events, so the addon uses the stable event name.
export const GLOBALS_UPDATED = "globalsUpdated";

export const DEFAULT_LOCALES = [
  { value: "en", title: "English" },
  { value: "de", title: "Deutsch" },
  { value: "fr", title: "Français" }
];
