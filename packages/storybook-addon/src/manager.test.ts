import { afterEach, describe, expect, it, vi } from "vitest";

const { on, register } = vi.hoisted(() => ({ on: vi.fn(), register: vi.fn((_id: string, setup: () => void) => setup()) }));
vi.mock("storybook/manager-api", () => ({ addons: { register, getChannel: () => ({ on }) } }));
vi.mock("storybook/internal/core-events", () => ({ GLOBALS_UPDATED: "globalsUpdated" }));

afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
  vi.resetModules();
});

type Frame = { id: string; src: string };

async function loadManager(frames: { preview?: string; refs?: string[] }) {
  const previewFrame = frames.preview ? { id: "storybook-preview-iframe", src: frames.preview } : null;
  const refFrames: Frame[] = (frames.refs ?? []).map((src, index) => ({ id: `storybook-ref-${String.fromCharCode(97 + index)}`, src }));
  vi.stubGlobal("document", {
    getElementById: (id: string) => (id === "storybook-preview-iframe" ? previewFrame : null),
    querySelectorAll: (selector: string) => (selector === 'iframe[id^="storybook-ref-"]' ? refFrames : [])
  });
  await import("./manager");
  const update = on.mock.calls[0]![1] as (event: { globals: { locale: unknown } }) => void;
  return { previewFrame, refFrames, update };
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
