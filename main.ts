// Ember Banner hand-in program (Node 22, standard library only). Copies
// game/ and screenshots/ beside this file into the output directory and
// writes dossier.json with the vendored make.fun library. Before writing
// the dossier it validates every screenshot against the scorer's caps
// locally — count, byte size, real PNG/JPEG structure, long side at most
// 1280 and short side at least 480 — so a bad capture fails here with a
// readable reason instead of at the gate. The v5 build ships nine maps
// (night ambush, castle siege, the Ashen Terraces and the Cinderfall
// Basin included), the living Ember Tide with brass vents that drain
// and redirect it, Malachar's telegraphed Cinder Slam, tier-2
// promotions, enemy intent telegraphs, elevation, shattering
// emberglass, a replay scrubber and New Game+; the screenshot gate is
// unchanged.
//
// Run locally:  mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts

import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

const SHOT_MAX_COUNT = 4;
const SHOT_MIN_COUNT = 3;
const SHOT_MAX_BYTES = 262144;
const SHOT_LONG_MAX = 1280;
const SHOT_SHORT_MIN = 480;

// Read a PNG's IHDR or a JPEG's start-of-frame segment for real pixel
// dimensions; returns null when the bytes are neither format.
function imageSize(bytes: Uint8Array): { width: number; height: number } | null {
  const pngMagic = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  if (bytes.length >= 24 && pngMagic.every((b, i) => bytes[i] === b)) {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    return { width: view.getUint32(16), height: view.getUint32(20) };
  }
  if (bytes.length >= 4 && bytes[0] === 0xff && bytes[1] === 0xd8) {
    let at = 2;
    while (at + 4 <= bytes.length) {
      if (bytes[at] !== 0xff) return null;
      const marker = bytes[at + 1]!;
      const length = (bytes[at + 2]! << 8) | bytes[at + 3]!;
      if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
        const height = (bytes[at + 5]! << 8) | bytes[at + 6]!;
        const width = (bytes[at + 7]! << 8) | bytes[at + 8]!;
        return { width, height };
      }
      at += 2 + length;
    }
  }
  return null;
}

function validateScreenshots(dir: string): string[] {
  const problems: string[] = [];
  if (!existsSync(dir)) return ['screenshots/: missing'];
  const names = readdirSync(dir).filter((n) => !n.startsWith('.')).sort();
  if (names.length < SHOT_MIN_COUNT) problems.push(`screenshots/: ${names.length} images, need ${SHOT_MIN_COUNT}-${SHOT_MAX_COUNT}`);
  if (names.length > SHOT_MAX_COUNT) problems.push(`screenshots/: ${names.length} images, max ${SHOT_MAX_COUNT}`);
  for (const name of names) {
    const bytes = readFileSync(join(dir, name));
    if (bytes.length > SHOT_MAX_BYTES) problems.push(`screenshots/${name}: ${bytes.length} bytes, max ${SHOT_MAX_BYTES}`);
    const size = imageSize(new Uint8Array(bytes));
    if (!size) {
      problems.push(`screenshots/${name}: not a readable PNG or JPEG`);
      continue;
    }
    const long = Math.max(size.width, size.height);
    const short = Math.min(size.width, size.height);
    if (long > SHOT_LONG_MAX) problems.push(`screenshots/${name}: long side ${long}px, max ${SHOT_LONG_MAX}`);
    if (short < SHOT_SHORT_MIN) problems.push(`screenshots/${name}: short side ${short}px, min ${SHOT_SHORT_MIN}`);
  }
  return problems;
}

function validateGamePage(): string[] {
  const index = join(here, 'game', 'index.html');
  if (!existsSync(index)) return ['game/index.html: missing'];
  const bytes = readFileSync(index);
  if (bytes.length === 0) return ['game/index.html: empty'];
  if (bytes.length > 1048576) return [`game/index.html: ${bytes.length} bytes, max 1048576`];
  return [];
}

const shotProblems = [...validateGamePage(), ...validateScreenshots(join(here, 'screenshots'))];
if (shotProblems.length > 0) {
  console.error('main.ts: screenshot validation failed:');
  for (const problem of shotProblems) console.error(`  ${problem}`);
  process.exitCode = 1;
} else {
  mkdirSync(out, { recursive: true });
  cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });
  mkdirSync(join(out, 'screenshots'), { recursive: true });
  cpSync(join(here, 'screenshots'), join(out, 'screenshots'), { recursive: true });
  try {
    const dossier = buildDossier(out, {
      text_max_bytes: 163840,
      screenshots: { max: 4, max_bytes: 262144 },
      game_max_files: 993,
      game_max_bytes: 50331648,
      game_path_max_bytes: 1000,
    });
    writeFileSync(join(out, 'dossier.json'), dossier);
    console.log(`main.ts: dossier.json written (${dossier.length} bytes) — Ember Banner v5: 9 maps, Ember Tide + vents, Cinder Slam, intent telegraphs, elevation, emberglass, tier-2 promotions, siege, replay, NG+`);
  } catch (err) {
    if (!(err instanceof DossierError)) throw err;
    console.error(`main.ts: no dossier.json written: ${err.message}`);
    process.exitCode = 1;
  }
}
