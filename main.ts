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
//   screenshots/  a copy of this repo's screenshots (4 images: board, detail, filtered, model evidence)
//   dossier.json  the submission dossier, built from /output by the kit's
//                 vendor library (dashboard files + screenshots, first
//                 screenshot is the cover)

import { accessSync, constants as fsConstants, cpSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-board.ts';
import { scoreSnapshot, type Snapshot } from './lib/model.ts';

const REPO_DIR = resolve(dirname(fileURLToPath(import.meta.url)));
const OUT_DIR = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
const SEALED_DIR = '/input';

function usageLine(): string {
  return 'token radar: no readable snapshot found: set MAKEFUN_INPUT_DIR, pass --input <snapshot.json|directory>, or mount the sealed /input';
}

// A candidate input directory contributes its snapshot.json, or nothing.
function snapshotCandidate(dir: string | undefined): string | null {
  if (dir === undefined || dir === '') return null;
  return join(dir, 'snapshot.json');
}

// existsSync only stats the path; a file can exist yet be unreadable
// (that is exactly how the platform run died: stat passed, read threw
// EACCES). A candidate only counts when it can actually be opened.
function isReadableFile(path: string): boolean {
  try {
    accessSync(path, fsConstants.R_OK);
    return true;
  } catch {
    return false;
  }
}

// Candidates in platform order: MAKEFUN_INPUT_DIR, then --input, then
// the sealed /input, then the kit's documented layout (input/ beside the
// repo) and the platform's repo root. The first one that exists and is
// readable wins; when none does, the caller reports it instead of crashing
// on the read.
function resolveSnapshotPath(argv: string[]): string | null {
  const at = argv.indexOf('--input');
  if (at !== -1 && argv[at + 1] === undefined) return null;
  const candidates: (string | null)[] = [
    snapshotCandidate(process.env.MAKEFUN_INPUT_DIR),
  ];
  if (at !== -1) {
    const given = argv[at + 1] as string;
    candidates.push(given.endsWith('.json') ? given : join(given, 'snapshot.json'));
  }
  candidates.push(join(SEALED_DIR, 'snapshot.json'));
  // Last resorts: the kit's documented layout (input/ beside the repo) and
  // the platform's repo root. Both are read-only checks.
  candidates.push(join(REPO_DIR, 'input', 'snapshot.json'));
  candidates.push(join('/bot', 'input', 'snapshot.json'));
  for (const candidate of candidates) {
    if (candidate !== null && existsSync(candidate) && isReadableFile(candidate)) {
      return candidate;
    }
  }
  return null;
}

function main(argv: string[]): void {
  const snapshotPath = resolveSnapshotPath(argv);
  if (snapshotPath === null) {
    console.error(
      'token radar: no readable snapshot found (tried MAKEFUN_INPUT_DIR, --input, /input/snapshot.json, input/ beside the repo and /bot/input/snapshot.json)',
    );
    console.log(usageLine());
    process.exit(1);
  }
  console.log(`token radar: input ${snapshotPath}, output ${OUT_DIR}, node ${process.version}, cwd ${process.cwd()}`);
  const parsed: unknown = JSON.parse(readFileSync(snapshotPath, 'utf8'));
  if (
    typeof parsed !== 'object' ||
    parsed === null ||
    !Array.isArray((parsed as Snapshot).protocols) ||
    !Array.isArray((parsed as Snapshot).watchlist)
  ) {
    console.error(
      'token radar: snapshot is not shaped like a token snapshot (expected protocols and watchlist arrays)',
    );
    process.exit(1);
  }
  const snapshot = parsed as Snapshot;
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
    `token radar: wrote ${OUT_DIR}/board.json, ${OUT_DIR}/data.js, ${OUT_DIR}/dashboard (3 files), ${OUT_DIR}/screenshots (4 images: board, detail, filtered, model evidence) and ${OUT_DIR}/dossier.json`,
  );
}

// Any uncaught startup failure prints its stack to stderr before
// exiting, so a future platform run is diagnosable instead of silent.
try {
  main(process.argv.slice(2));
} catch (err) {
  console.error(err instanceof Error ? err.stack : String(err));
  process.exit(1);
}
