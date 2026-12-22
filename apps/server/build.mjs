import { readFileSync } from "node:fs";
import { build } from "esbuild";

// Bundle our own code, including the shared package, and leave npm packages in node_modules.
const { dependencies } = JSON.parse(readFileSync("package.json", "utf8"));
const external = Object.keys(dependencies).filter((name) => name !== "@krikbuzz/shared");

await build({
  entryPoints: { index: "src/index.ts", warmCommentary: "src/cli/warmCommentary.ts" },
  outdir: "dist",
  bundle: true,
  platform: "node",
  format: "esm",
  target: "node22",
  sourcemap: true,
  external: external.flatMap((name) => [name, `${name}/*`]),
});
