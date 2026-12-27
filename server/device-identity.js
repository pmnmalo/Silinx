// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The parts of a project's devices on its bench as they are on the disk (core/device-identity.js, #11362), and what was kept
// before with no part given its device's now, before a git command writes the bench (server/git.js keepTrust).
import * as P from './projects.js';
import { benchFileOf } from '../core/bench-doc.js';
import { REWRITTEN, deviceBuildDir } from '../core/bench-device-moves.js';
import { deviceParts, recordWithPart } from '../core/device-identity.js';
import { benchTexts } from './bench-texts.js';
import { readOwn, writeOwn } from './own-files.js';
import { partSerials } from './board-serials.js';

/** The part of each device of the project `name`: { its name: its part's id }; {} with no bench. */
export async function projectDeviceParts(name) {
  const files = await P.fileTree(name), file = benchFileOf(files);
  if (!file) return {};
  const texts = await benchTexts(name, files, file);
  return deviceParts(texts[file], texts);
}

/** The serial numbers and the builds' records of the project `name` that say no part: their devices' now. */
export async function keepDeviceParts(name) {
  const parts = await projectDeviceParts(name).catch(() => ({}));
  if (!Object.keys(parts).length) return;
  await partSerials(await P.readProject(name), name, parts);
  const dir = P.projectDir(name);
  for (const [id, part] of Object.entries(parts)) {
    for (const f of REWRITTEN.filter(x => x.endsWith('.json'))) {
      const at = `${deviceBuildDir(id)}/${f}`;
      // (one not there, or behind a link: as it is)
      const text = await readOwn(dir, at, 'utf8').then(t => recordWithPart(t, part), () => null);
      if (text) await writeOwn(dir, at, text).catch(() => {});
    }
  }
}
