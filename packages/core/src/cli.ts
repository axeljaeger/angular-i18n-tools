#!/usr/bin/env node
import { runCli } from "./check.js";
import { isEntryPoint } from "./entry-point.js";
export { runCli } from "./check.js";

if (isEntryPoint(import.meta.url, process.argv[1])) {
  runCli().then(exitCode => { process.exitCode = exitCode; }).catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  });
}
