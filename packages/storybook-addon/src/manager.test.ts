import { afterEach, describe, expect, it, vi } from "vitest";

const { on, register, hostGlobals } = vi.hoisted(() => {
  const hostGlobals: Record<string, unknown> = {};
  const api = { getGlobals: () => hostGlobals };
  return { on: vi.fn(), register: vi.fn((_id: string, setup: (api: unknown) => void) => setup(api)), hostGlobals };
});
vi.mock("storybook/manager-api", () => ({ addons: { register, getChannel: () => ({ on }) } }));

afterEach(() => {
  for (const key of Object.keys(hostGlobals)) {
    delete hostGlobals[key];
  }
  vi.unstubAllGlobals();
  vi.clearAllMocks();
  vi.resetModules();
});

type Frame = { id: string; src: string };

async function loadManager(frames: { preview?: string; refs?: string[]; hostLocale?: string }) {
  if (frames.hostLocale) {
    hostGlobals.locale = frames.hostLocale;
  }
  const observers: ((records: unknown[]) => void)[] = [];
  vi.stubGlobal(
    "MutationObserver",
    class {
      constructor(private readonly callback: (records: unknown[]) => void) {}
      observe() {
        observers.push(this.callback);
      }
    }
  );
  const previewFrame = frames.preview ? { id: "storybook-preview-iframe", src: frames.preview } : null;
  const refFrames: Frame[] = (frames.refs ?? []).map((src, index) => ({ id: `storybook-ref-${String.fromCharCode(97 + index)}`, src }));
  vi.stubGlobal("document", {
    body: {},
    getElementById: (id: string) => (id === "storybook-preview-iframe" ? previewFrame : null),
    querySelectorAll: (selector: string) => (selector === 'iframe[id^="storybook-ref-"]' ? refFrames : [])
  });
  await import("./manager");
  const update = on.mock.calls[0]![1] as (event: { globals: { locale: unknown } }) => void;
  // Report every ref frame as an attribute mutation, plus an unrelated one the observer must ignore.
  const mutate = () => {
    const records = [
      { type: "attributes", target: { tagName: "IMG", id: "logo", querySelector: () => null } },
      ...refFrames.map((frame) => ({ type: "attributes", target: { ...frame, tagName: "IFRAME", querySelector: () => null } }))
    ];
    observers.forEach((callback) => callback(records));
  };
  const mutateUnrelated = () =>
    observers.forEach((callback) =>
      callback([{ type: "childList", addedNodes: [{ tagName: "DIV", id: "x", querySelector: () => null }] }])
    );
  return { previewFrame, refFrames, update, mutate, mutateUnrelated };
}

describe("locale manager reload", () => {
  it("navigates a composed ref iframe from the manager", async () => {
    const { refFrames, update } = await loadManager({
      refs: ["https://example.com/iframe.html?id=sample--default&viewMode=story&args=name:Alex#preview"]
    });
    const iframe = refFrames[0]!;

    update({ globals: { locale: "en" } });
    expect(iframe.src).toBe("https://example.com/iframe.html?id=sample--default&viewMode=story&args=name:Alex#preview");

    update({ globals: { locale: "de" } });
    expect(new URL(iframe.src).searchParams.get("globals")).toBe("locale:de");
    expect(iframe.src).not.toContain("locale=fr");

    update({ globals: { locale: "fr" } });
    const target = new URL(iframe.src);
    expect(target.searchParams.get("locale")).toBe("fr");
    expect(target.searchParams.get("globals")).toBe("locale:fr");
    expect(target.searchParams.get("id")).toBe("sample--default");
    expect(target.searchParams.get("args")).toBe("name:Alex");
    expect(target.hash).toBe("#preview");
  });

  it("navigates the preview and composed ref iframes independently", async () => {
    const { previewFrame, refFrames, update } = await loadManager({
      preview: "https://example.com/iframe.html?id=preview--story&globals=locale:en&locale=en",
      refs: ["https://example.com/iframe.html?id=ref--story&globals=locale:en&locale=en"]
    });
    const preview = previewFrame!;
    const ref = refFrames[0]!;

    update({ globals: { locale: "en" } });
    expect(preview.src).toContain("locale=en");
    expect(ref.src).toContain("locale=en");

    update({ globals: { locale: "de" } });
    expect(new URL(preview.src).searchParams.get("locale")).toBe("de");
    expect(new URL(ref.src).searchParams.get("locale")).toBe("de");
  });

  it("does not reload a composed ref iframe when it already has the locale", async () => {
    const start = "https://example.com/iframe.html?id=sample--default&viewMode=story&globals=theme:dark;locale:de&locale=de";
    const { refFrames, update } = await loadManager({ refs: [start] });
    const iframe = refFrames[0]!;

    update({ globals: { locale: "de" } });
    expect(iframe.src).toBe(start);
  });
});

describe("composed ref frames created or re-pointed later", () => {
  it("gives a ref frame added after a locale change the current locale", async () => {
    const { refFrames, update, mutate } = await loadManager({ hostLocale: "en" });

    hostGlobals.locale = "de";
    update({ globals: { locale: "de" } });

    refFrames.push({ id: "storybook-ref-frontend", src: "https://example.com/frontend/iframe.html?id=button--primary&viewMode=story" });
    mutate();

    const target = new URL(refFrames[0]!.src);
    expect(target.searchParams.get("locale")).toBe("de");
    expect(target.searchParams.get("globals")).toBe("locale:de");
    expect(target.searchParams.get("id")).toBe("button--primary");
  });

  it("gives a ref frame without locale the current locale already at startup", async () => {
    const { refFrames } = await loadManager({ hostLocale: "fr", refs: ["https://example.com/iframe.html?id=a--b"] });
    expect(new URL(refFrames[0]!.src).searchParams.get("locale")).toBe("fr");
  });

  it("restores the locale when a ref frame's src changes to a URL without it", async () => {
    const { refFrames, mutate } = await loadManager({
      hostLocale: "de",
      refs: ["https://example.com/iframe.html?id=a--b&globals=locale:de&locale=de"]
    });
    const iframe = refFrames[0]!;

    iframe.src = "https://example.com/iframe.html?id=c--d&viewMode=story";
    mutate();

    const target = new URL(iframe.src);
    expect(target.searchParams.get("locale")).toBe("de");
    expect(target.searchParams.get("globals")).toBe("locale:de");
    expect(target.searchParams.get("id")).toBe("c--d");
  });

  it("does not reload a ref frame that already has the locale", async () => {
    const start = "https://example.com/iframe.html?id=a--b&globals=theme:dark;locale:de&locale=de";
    const { refFrames, update, mutate } = await loadManager({ hostLocale: "de", refs: [start] });
    const iframe = refFrames[0]!;
    const assignments: string[] = [];
    let current = iframe.src;
    Object.defineProperty(iframe, "src", {
      get: () => current,
      set: (value: string) => {
        assignments.push(value);
        current = value;
      }
    });

    mutate();
    mutate();
    update({ globals: { locale: "de" } });

    expect(assignments).toEqual([]);
    expect(iframe.src).toBe(start);
  });

  it("does not reload a ref frame twice when the observer fixed it before GLOBALS_UPDATED", async () => {
    const { refFrames, update, mutate } = await loadManager({ hostLocale: "en" });

    hostGlobals.locale = "de";
    refFrames.push({ id: "storybook-ref-frontend", src: "https://example.com/iframe.html?id=a--b" });
    mutate();
    const fixed = refFrames[0]!.src;

    update({ globals: { locale: "de" } });
    expect(refFrames[0]!.src).toBe(fixed);
  });

  it("ignores mutations that do not involve a ref frame", async () => {
    const { refFrames, mutateUnrelated } = await loadManager({ hostLocale: "en" });

    hostGlobals.locale = "de";
    refFrames.push({ id: "storybook-ref-frontend", src: "https://example.com/iframe.html?id=a--b" });
    mutateUnrelated();

    expect(refFrames[0]!.src).toBe("https://example.com/iframe.html?id=a--b");
  });
});
