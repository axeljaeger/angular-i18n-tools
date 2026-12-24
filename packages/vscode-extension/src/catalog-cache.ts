import { createCatalog, type LocalizationCatalog, type WorkspaceFile } from "@angular-i18n-tools/core";

export interface CatalogSnapshot {
  files: WorkspaceFile[];
  catalog: LocalizationCatalog;
}

/**
 * Caches the scanned workspace. A scan that is invalidated while it runs is repeated,
 * so neither callers nor `onLoaded` ever receive a snapshot that is already outdated.
 */
export class CatalogCache {
  private snapshot: CatalogSnapshot | undefined;
  private pending: Promise<CatalogSnapshot> | undefined;
  private generation = 0;

  constructor(
    private readonly readFiles: () => Promise<WorkspaceFile[]>,
    private readonly onLoaded: (snapshot: CatalogSnapshot) => void
  ) {}

  async get(): Promise<CatalogSnapshot> {
    if (this.snapshot) {
      return this.snapshot;
    }

    this.pending ??= this.load();

    return this.pending;
  }

  /** Discards the cached scan and loads a new one, even if nobody else asks for it. */
  async reload(): Promise<void> {
    this.generation += 1;
    this.snapshot = undefined;
    await this.get();
  }

  private async load(): Promise<CatalogSnapshot> {
    try {
      let generation: number;
      let files: WorkspaceFile[];

      do {
        generation = this.generation;
        files = await this.readFiles();
      } while (generation !== this.generation);

      const snapshot = { files, catalog: createCatalog(files) };

      this.snapshot = snapshot;
      this.onLoaded(snapshot);

      return snapshot;
    } finally {
      this.pending = undefined;
    }
  }
}
