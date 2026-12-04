import { GLOBALS_UPDATED } from "storybook/internal/core-events";
import { addons } from "storybook/manager-api";
import { ADDON_ID, LOCALE_GLOBAL } from "./constants";
import { createLocaleGate, readLocaleFromUrl, withLocale } from "./locale-url";

const previewFrameId = "storybook-preview-iframe";
const localeChangedByFrame = new Map<string, ReturnType<typeof createLocaleGate>>();

interface GlobalsUpdatedEvent {
  globals?: Record<string, unknown>;
}

addons.register(ADDON_ID, () => {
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
});

function isPreviewFrame(value: HTMLElement | null): value is HTMLIFrameElement {
  return value !== null && "src" in value && typeof value.src === "string";
}

function findLocaleFrames(): HTMLIFrameElement[] {
  const frames: HTMLIFrameElement[] = [];

  const previewFrame = document.getElementById(previewFrameId);
  if (isPreviewFrame(previewFrame) && previewFrame.src.length > 0) {
    frames.push(previewFrame);
  }

  for (const frame of document.querySelectorAll('iframe[id^="storybook-ref-"]')) {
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
