import { readFileSync } from "node:fs";
import { defineConfig } from "tsup";

export default defineConfig({
  entry: ["src/index.ts"],
  format: ["esm"],
  target: "es2022",
  dts: true,
  clean: true,
  // Keep lazy security checks in the single-file CLI used by installed clients.
  splitting: false,
  noExternal: ["semver"],
  sourcemap: true,
  // Provide a CJS require() shim so bundled CJS deps (chalk@4) can require Node built-ins
  banner: {
    js: [
      "#!/usr/bin/env node",
      "/*! semver\n" + readFileSync("node_modules/semver/LICENSE", "utf8") + "*/",
      'import { createRequire as __createRequire } from "node:module";',
      "const require = __createRequire(import.meta.url);",
    ].join("\n"),
  },
});
