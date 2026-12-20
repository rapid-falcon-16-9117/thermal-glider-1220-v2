// THERMAL — dossier builder.
// Copies the playable game and its screenshots into the output mount and
// writes a short summary a grader (or a curious human) can read cold.
// Node standard library only; safe from any working directory.
import { mkdirSync, readFileSync, readdirSync, statSync, writeFileSync, chmodSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = dirname(fileURLToPath(import.meta.url));
const outRoot = process.env.MAKEFUN_OUTPUT_DIR || "/output";

// Fresh files only, explicit modes: the output mount itself is never
// deleted, renamed, or chmodded — we only create things inside it.
function ensureDir(path: string): void {
  mkdirSync(path, { recursive: true, mode: 0o755 });
  if (path !== outRoot) chmodSync(path, 0o755);
}
function putFile(rel: string, data: Buffer | string): number {
  const dest = join(outRoot, rel);
  ensureDir(dirname(dest));
  writeFileSync(dest, data, { mode: 0o644 });
  chmodSync(dest, 0o644);
  return typeof data === "string" ? Buffer.byteLength(data) : data.length;
}
function copyFresh(rel: string): number {
  // Read + write by hand so no source permission bits ride along.
  return putFile(rel, readFileSync(join(repoRoot, rel)));
}

const shots = readdirSync(join(repoRoot, "screenshots"))
  .filter((name) => name.endsWith(".jpg"))
  .sort();
if (shots.length !== 4) throw new Error(`expected 4 screenshots, found ${shots.length}`);
// Walk JPEG markers to the start-of-frame segment and read the true
// pixel size, so a mis-rendered screenshot fails here, not at grading.
function jpegSize(buf: Buffer): { width: number; height: number } {
  let i = 2;
  while (i + 9 < buf.length) {
    if (buf[i] !== 0xff) throw new Error("corrupt JPEG marker stream");
    const marker = buf[i + 1];
    const segLen = buf.readUInt16BE(i + 2);
    if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
      return { height: buf.readUInt16BE(i + 5), width: buf.readUInt16BE(i + 7) };
    }
    i += 2 + segLen;
  }
  throw new Error("no JPEG start-of-frame segment found");
}
for (const name of shots) {
  const buf = readFileSync(join(repoRoot, "screenshots", name));
  if (buf[0] !== 0xff || buf[1] !== 0xd8) throw new Error(`${name} is not a JPEG`);
  if (buf.length >= 256 * 1024) throw new Error(`${name} exceeds 256KiB`);
  const { width, height } = jpegSize(buf);
  if (width !== 1280 || height !== 720) throw new Error(`${name} is ${width}x${height}, want 1280x720`);
}

const written: Array<{ path: string; bytes: number }> = [];
written.push({ path: "game/index.html", bytes: copyFresh("game/index.html") });
for (const name of shots) {
  written.push({ path: `screenshots/${name}`, bytes: copyFresh(`screenshots/${name}`) });
}
written.push({ path: "README.md", bytes: copyFresh("README.md") });
written.push({ path: "LICENSE", bytes: copyFresh("LICENSE") });

const dossier = {
  title: "THERMAL",
  hook: "No engine. Ride rising air, thread the rings, land it.",
  routes: 4,
  ringsPerRoute: 12,
  ringsTotal: 48,
  thermalsPerRoute: 9,
  grades: ["S", "A", "B", "C", "D"],
  controls: "Arrow keys / WASD to bank, pitch and trade speed for height; drag on touch.",
  files: written,
};
written.push({ path: "dossier.json", bytes: putFile("dossier.json", JSON.stringify(dossier, null, 2) + "\n") });

const index = [
  "# THERMAL",
  "",
  dossier.hook,
  "",
  `- ${dossier.routes} coastal routes, ${dossier.ringsPerRoute} numbered rings each (${dossier.ringsTotal} total)`,
  `- ${dossier.thermalsPerRoute} thermals per route — the only way up`,
  "- Land on the strip for an S–D grade",
  "",
  "Play: open `game/index.html`. Cover: `screenshots/01-cover.jpg`.",
  "",
].join("\n");
written.push({ path: "index.md", bytes: putFile("index.md", index) });

for (const f of written) {
  const size = statSync(join(outRoot, f.path)).size;
  if (size !== f.bytes) throw new Error(`size mismatch writing ${f.path}`);
}
console.log(`THERMAL dossier: ${written.length} files -> ${outRoot}`);
for (const f of written) console.log(`  ${f.path}  ${f.bytes} bytes`);
