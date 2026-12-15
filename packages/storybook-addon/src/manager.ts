import { addons, type API } from "storybook/manager-api";
import { ADDON_ID, GLOBALS_UPDATED, LOCALE_GLOBAL } from "./constants";
import { createLocaleGate, readLocaleFromUrl, withLocale } from "./locale-url";

const previewFrameId = "storybook-preview-iframe";
const refFrameSelector = 'iframe[id^="storybook-ref-"]';
const localeChangedByFrame = new Map<string, ReturnType<typeof createLocaleGate>>();

interface GlobalsUpdatedEvent {
  globals?: Record<string, unknown>;
}

addons.register(ADDON_ID, (api: API) => {
  addons.getChannel().on(GLOBALS_UPDATED, (event: GlobalsUpdatedEvent) => {
    const locale = event.globals?.[LOCALE_GLOBAL];
    if (typeof locale !== "string" || typeof document === "undefined") {
      return;
    }

    for (const iframe of findLocaleFrames()) {
      if (!localeChangedForFrame(iframe, locale)) {
        continue;
      }

      // The embedded browser does not apply a navigation started inside the preview iframe.
      // The manager is the parent of that iframe, so it navigates the frame directly.
      iframe.src = withLocale(iframe.src, locale);
    }
  });

  watchRefFrames(() => {
    const locale = api.getGlobals()?.[LOCALE_GLOBAL];
    return typeof locale === "string" ? locale : undefined;
  });
});

// Storybook creates a composed ref's iframe only when one of its stories is first opened,
// and that frame's URL carries no locale. Without it, the ref loads its default locale and
// reports it back, which resets the host's locale. Give new and re-pointed ref frames the
// current locale before they load.
function watchRefFrames(currentLocale: () => string | undefined): void {
  if (typeof document === "undefined" || typeof MutationObserver === "undefined" || !document.body) {
    return;
  }

  const applyLocale = () => {
    const locale = currentLocale();
    if (locale === undefined) {
      return;
    }

    for (const iframe of findRefFrames()) {
      if (readLocaleFromUrl(iframe.src) === locale) {
        continue;
      }

      iframe.src = withLocale(iframe.src, locale);
      // The frame now shows this locale, so the next GLOBALS_UPDATED with it is not a switch.
      localeChangedForFrame(iframe, locale);
    }
  };

  applyLocale();
  new MutationObserver(applyLocale).observe(document.body, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ["src"]
  });
}

function isPreviewFrame(value: HTMLElement | null): value is HTMLIFrameElement {
  return value !== null && "src" in value && typeof value.src === "string";
}

function findLocaleFrames(): HTMLIFrameElement[] {
  const frames: HTMLIFrameElement[] = [];

  const previewFrame = document.getElementById(previewFrameId);
  if (isPreviewFrame(previewFrame) && previewFrame.src.length > 0) {
    frames.push(previewFrame);
  }

  frames.push(...findRefFrames());
  return frames;
}

function findRefFrames(): HTMLIFrameElement[] {
  const frames: HTMLIFrameElement[] = [];
  for (const frame of document.querySelectorAll(refFrameSelector)) {
    if (isRefFrame(frame) && frame.src.length > 0) {
      frames.push(frame);
    }
  }
  return frames;
}

function localeChangedForFrame(iframe: HTMLIFrameElement, locale: string): boolean {
  const gate = localeChangedByFrame.get(iframe.id) ?? createLocaleGate();
  localeChangedByFrame.set(iframe.id, gate);
  return gate(readLocaleFromUrl(iframe.src), locale);
}

function isRefFrame(value: Element): value is HTMLIFrameElement {
  return "src" in value && typeof value.src === "string";
}
