import { addons } from "storybook/preview-api";
import { DEFAULT_LOCALES, GLOBALS_UPDATED, LOCALE_GLOBAL } from "./constants";
import { createLocaleGate, readLocaleFromUrl } from "./locale-url";

type Globals = Record<string, unknown>;

// Structural subset of Storybook's decorator type; the public entry points do not export it.
type Decorator = <T>(story: () => T, context: { globals: Globals }) => T;

interface GlobalsUpdatedEvent {
  globals?: Record<string, unknown>;
}

const localeChanged = createLocaleGate();

installLocaleReloadHandler();

const withAngularI18nLocale: Decorator = (story, context) => {
  const locale = context.globals[LOCALE_GLOBAL];

  if (typeof document !== "undefined" && typeof locale === "string") {
    document.documentElement.lang = locale;
  }

  return story();
};

const preview = {
  globalTypes: {
    [LOCALE_GLOBAL]: {
      name: "Locale",
      description: "Locale used when the Storybook preview is loaded.",
      toolbar: {
        icon: "globe" as const,
        items: DEFAULT_LOCALES,
        dynamicTitle: true
      }
    }
  },
  initialGlobals: {
    [LOCALE_GLOBAL]: "en"
  },
  decorators: [withAngularI18nLocale]
};

export const globalTypes = preview.globalTypes;
export const initialGlobals: Globals = preview.initialGlobals;
export const decorators = preview.decorators;
export default preview;

function installLocaleReloadHandler(): void {
  if (typeof window === "undefined") {
    return;
  }

  addons.getChannel().on(GLOBALS_UPDATED, (event: GlobalsUpdatedEvent) => {
    const locale = event.globals?.[LOCALE_GLOBAL];
    if (typeof locale !== "string" || !localeChanged(readLocaleFromUrl(window.location.href), locale)) {
      return;
    }

    // Storybook re-renders the story while the manager reloads the iframe.
    // Hide that half-translated render so the page changes only once.
    if (document.body) {
      document.body.style.visibility = "hidden";
    }
  });
}
