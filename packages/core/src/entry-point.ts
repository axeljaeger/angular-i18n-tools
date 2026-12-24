import { realpathSync } from "node:fs";
import { pathToFileURL } from "node:url";

/** Whether the module was started as a script, also through a symlink such as `node_modules/.bin/*`. */
export function isEntryPoint(moduleUrl: string, scriptPath: string | undefined): boolean {
  if (!scriptPath) return false;

  try {
    return moduleUrl === pathToFileURL(realpathSync(scriptPath)).href;
  } catch {
    return false;
  }
}
