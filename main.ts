// Token Radar: build the board, the dashboard payload and the dossier.
//
// Usage: node main.ts --input <snapshot.json | directory>
// Without --input it looks for the sealed snapshot at /input/snapshot.json.
//
// Everything lands in /output:
//   board.json    the 198 ranked rows, with their model breakdown and farm plan
//   data.js       the dashboard payload (window.RADAR), the board without the
//                 farm plans plus the live-token list and the multiples table
//   dashboard/    a copy of this repo's dashboard (3 files)
//   screenshots/  a copy of this repo's screenshots (3 images)
//   dossier.json  the submission dossier, built from /output by the kit's
//                 vendor library (dashboard files + screenshots, first
//                 screenshot is the cover)

import { cpSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-board.ts';
import { scoreSnapshot, type Snapshot } from './lib/model.ts';

const REPO_DIR = resolve(dirname(fileURLToPath(import.meta.url)));
const OUT_DIR = '/output';
const SEALED_DIR = '/input';

function usageLine(): string {
  return 'token radar: no snapshot at /input/snapshot.json: pass --input <snapshot.json|directory> or mount the sealed /input';
}

function resolveSnapshotPath(argv: string[]): string | null {
  const at = argv.indexOf('--input');
  if (at === -1) return join(SEALED_DIR, 'snapshot.json');
  const given = argv[at + 1];
  if (given === undefined) return null;
  if (given.endsWith('.json')) return given;
  return join(given, 'snapshot.json');
}

function main(argv: string[]): void {
  const snapshotPath = resolveSnapshotPath(argv);
  if (snapshotPath === null || !existsSync(snapshotPath)) {
    console.log(usageLine());
    return;
  }
  const snapshot = JSON.parse(readFileSync(snapshotPath, 'utf8')) as Snapshot;
  const { board, radar, counts } = scoreSnapshot(snapshot);

  mkdirSync(OUT_DIR, { recursive: true });
  writeFileSync(join(OUT_DIR, 'board.json'), JSON.stringify(board) + '\n');
  writeFileSync(join(OUT_DIR, 'data.js'), `window.RADAR=${JSON.stringify(radar)};\n`);

  const dashboardIn = join(REPO_DIR, 'dashboard');
  const shotsIn = join(REPO_DIR, 'screenshots');
  cpSync(dashboardIn, join(OUT_DIR, 'dashboard'), { recursive: true });
  cpSync(shotsIn, join(OUT_DIR, 'screenshots'), { recursive: true });

  const dossier = buildDossier(OUT_DIR, { text_max_bytes: 65536 });
  // buildDossier returns the canonical dossier as bytes; write them out
  // exactly as they come back, without re-serialising them.
  writeFileSync(join(OUT_DIR, 'dossier.json'), dossier);

  const watchlist = counts.watchlist;
  const rows = counts.rows;
  const early = counts.early;
  const live = counts.live;
  const keptOut = counts.excluded;
  console.log(
    `token radar: ${counts.protocols} protocols, ${watchlist} on the watchlist, ${rows} rows scored (${early} early, ${live} live set aside, ${keptOut} wrapped or staked products kept out)`,
  );
  console.log(
    'token radar: wrote /output/board.json, /output/data.js, /output/dashboard (3 files), /output/screenshots (3 images) and /output/dossier.json',
  );
}

main(process.argv.slice(2));
