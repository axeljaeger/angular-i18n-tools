import { cp, copyFile, mkdir } from "node:fs/promises";

await mkdir("dist/runtime-localize", { recursive: true });
await copyFile("src/runtime-localize/schema.json", "dist/runtime-localize/schema.json");
// Templates for generated files are read at runtime next to the compiled schematics.
await cp("src/runtime-localize/files", "dist/runtime-localize/files", { recursive: true });
await cp("src/storybook-localize/files", "dist/storybook-localize/files", { recursive: true });
