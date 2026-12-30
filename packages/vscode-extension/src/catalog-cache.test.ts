import type { WorkspaceFile } from "@angular-i18n-tools/core";
import { describe, expect, it, vi } from "vitest";
import { CatalogCache, type CatalogSnapshot } from "./catalog-cache";

const before: WorkspaceFile[] = [{ path: "a.html", content: '<p i18n="@@home.before">Before</p>' }];
const after: WorkspaceFile[] = [{ path: "a.html", content: '<p i18n="@@home.after">After</p>' }];

function sourceIds(snapshot: CatalogSnapshot): string[] {
  return snapshot.catalog.sourceEntries.map((entry) => entry.id);
}

describe("CatalogCache", () => {
  it("scans once for concurrent and later requests", async () => {
    const readFiles = vi.fn(async () => before);
    const onLoaded = vi.fn();
    const cache = new CatalogCache(readFiles, onLoaded);

    const [first, second] = await Promise.all([cache.get(), cache.get()]);

    expect(second).toBe(first);
    expect(await cache.get()).toBe(first);
    expect(readFiles).toHaveBeenCalledTimes(1);
    expect(onLoaded).toHaveBeenCalledTimes(1);
  });

  it("publishes a new snapshot on reload without a further request", async () => {
    const readFiles = vi.fn(async () => after).mockResolvedValueOnce(before);
    const onLoaded = vi.fn();
    const cache = new CatalogCache(readFiles, onLoaded);

    await cache.get();
    await cache.reload();

    expect(onLoaded.mock.calls.map(([snapshot]) => sourceIds(snapshot))).toEqual([["home.before"], ["home.after"]]);
  });

  it("repeats a scan that was invalidated while it was running", async () => {
    let finishFirstScan!: (files: WorkspaceFile[]) => void;
    const firstScan = new Promise<WorkspaceFile[]>((resolve) => {
      finishFirstScan = resolve;
    });
    const readFiles = vi.fn(async () => after).mockReturnValueOnce(firstScan);
    const onLoaded = vi.fn();
    const cache = new CatalogCache(readFiles, onLoaded);

    const request = cache.get();
    const reload = cache.reload();
    finishFirstScan(before);
    await reload;

    expect(sourceIds(await request)).toEqual(["home.after"]);
    expect(sourceIds(await cache.get())).toEqual(["home.after"]);
    expect(onLoaded).toHaveBeenCalledTimes(1);
  });

  it("recovers after a failed scan", async () => {
    const readFiles = vi.fn(async () => after).mockRejectedValueOnce(new Error("unavailable"));
    const cache = new CatalogCache(readFiles, vi.fn());

    await expect(cache.get()).rejects.toThrow("unavailable");
    expect(sourceIds(await cache.get())).toEqual(["home.after"]);
  });
});
