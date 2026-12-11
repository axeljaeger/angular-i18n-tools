import { readFileSync } from "node:fs";
import { template } from "@angular-devkit/core";

/**
 * Renders a template file that ships next to the compiled generator.
 * Templates use the Angular devkit syntax: `<%= expression %>` inserts a value.
 */
export function renderTemplate(file: URL, values: Record<string, unknown>): string {
  return template<Record<string, unknown>>(readFileSync(file, "utf8"))(values);
}
