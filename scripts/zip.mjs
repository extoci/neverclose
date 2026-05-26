import { mkdir, rm } from "node:fs/promises";
import { spawnSync } from "node:child_process";

const outDir = "dist";
const outFile = `${outDir}/neverclose.zip`;
const files = ["manifest.json", "src", "assets", "README.md", "LICENSE"];

await mkdir(outDir, { recursive: true });
await rm(outFile, { force: true });

const result = spawnSync("zip", ["-r", outFile, ...files], {
  stdio: "inherit"
});

if (result.status !== 0) {
  process.exit(result.status ?? 1);
}
