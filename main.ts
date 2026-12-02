// NEON VOID — entry program for the make.fun "Make the best arcade game" bounty.
// Node 22+, standard library only. It hands the game in: it copies this folder's
// game/ (plain static files: game/index.html plus the scripts and styles it loads,
// no network request) and screenshots/ into the output directory, then writes
// output/dossier.json with the vendored make.fun library, which is the summary the
// judge reads. Run it locally with:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts

import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  buildDossier,
  DossierError,
  type DossierCaps,
} from './vendor/makefun-game.ts';

// The folder this file lives in, and where the hand-in goes. Inside the
// grader's container /output is the hand-in; outside it, MAKEFUN_OUTPUT_DIR
// stands in for /output so the entry can be checked on this machine first.
const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// The scorer's own caps, as the kit's starter uses them: the dossier text is
// capped at 160 KiB, at most 4 screenshots of at most 256 KiB each, game/ at
// most 993 files and 48 MiB in all, and no path under game/ over 1000 bytes.
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

mkdirSync(out, { recursive: true });

// Fail fast when the playable game is missing: a hand-in without
// game/index.html would be refused by the gate, so say so here
// instead of handing in an empty game/.
if (!existsSync(join(here, 'game', 'index.html'))) {
  throw new Error('main.ts: refusing to hand in: game/index.html is missing');
}

cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });
mkdirSync(join(out, 'screenshots'), { recursive: true });
if (existsSync(join(here, 'screenshots'))) {
  cpSync(join(here, 'screenshots'), join(out, 'screenshots'), { recursive: true });
}

try {
  writeFileSync(join(out, 'dossier.json'), buildDossier(out, caps));
  console.log('NEON VOID handed in: game/, screenshots/ and dossier.json written to', out);
} catch (err) {
  if (!(err instanceof DossierError)) throw err;
  // buildDossier stops at its first refusal; print it and exit 1. A local run
  // (above) is where this is read before submitting, since the grader keeps a
  // run's output from you.
  console.error(`main.ts: no dossier.json written: ${err.message}`);
  process.exitCode = 1;
}
