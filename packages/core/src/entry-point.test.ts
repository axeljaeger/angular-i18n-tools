import { mkdtemp, realpath, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { isEntryPoint } from "./entry-point";

describe("isEntryPoint", () => {
  let directory: string;
  let script: string;

  beforeEach(async () => {
    directory = await realpath(await mkdtemp(join(tmpdir(), "i18n-entry-")));
    script = join(directory, "cli.js");
    await writeFile(script, "");
  });

  afterEach(() => rm(directory, { recursive: true, force: true }));

  it("accepts the script path itself", () => {
    expect(isEntryPoint(pathToFileURL(script).href, script)).toBe(true);
  });

  it("accepts a symlink to the script, as npm creates for package binaries", async () => {
    const binary = join(directory, "angular-i18n-tools");
    await symlink(script, binary);

    expect(isEntryPoint(pathToFileURL(script).href, binary)).toBe(true);
  });

  it("rejects other scripts and missing paths", async () => {
    const other = join(directory, "other.js");
    await writeFile(other, "");
    const url = pathToFileURL(script).href;

    expect(isEntryPoint(url, other)).toBe(false);
    expect(isEntryPoint(url, join(directory, "missing.js"))).toBe(false);
    expect(isEntryPoint(url, undefined)).toBe(false);
  });
});
