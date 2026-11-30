// Copyright 2026 Pedro Maló
// SPDX-License-Identifier: AGPL-3.0-only
// The user's library of part packages on the local server (#6394, core/part-library.js): one file a part,
// <id>.silinx-part.json in the configuration folder's parts/ (~/.silinx/parts/, SILINX_CONFIG_DIR's). Only files of
// that name, regular ones of at most the package's size, are read (a link or a folder of that name is left out); each
// is checked again on every read. A test run whose configuration folder is the user's own never reads nor writes it
// (server/toolchain.js refuseUserConfigInTests).
import fs from 'node:fs';
import path from 'node:path';
import { configDir, refuseUserConfigInTests } from './toolchain.js';
import { PART_EXT, PART_LIMITS } from '../core/part-check.js';

const NAME = /^([a-z][a-z0-9_]*)\.silinx-part\.json$/;
const dirOf = () => path.join(configDir(), 'parts');

/** The library's store (core/part-library.js). */
export const libraryStore = () => ({
  async list() {
    refuseUserConfigInTests();
    let names;
    try { names = await fs.promises.readdir(dirOf()); } catch { return []; }
    const out = [];
    for (const n of names) {
      const m = NAME.exec(n);
      if (!m) continue;
      const full = path.join(dirOf(), n);
      const st = await fs.promises.lstat(full).catch(() => null);
      if (!st?.isFile()) continue;
      out.push({ id: m[1], text: st.size > PART_LIMITS.bytes ? ' '.repeat(PART_LIMITS.bytes + 1) : await fs.promises.readFile(full, 'utf8') });
    }
    return out;
  },
  async write(id, text) {
    refuseUserConfigInTests();
    await fs.promises.mkdir(dirOf(), { recursive: true, mode: 0o700 });
    // (atomically: a hidden file beside it, renamed over it)
    const file = path.join(dirOf(), `${id}${PART_EXT}`), tmp = path.join(dirOf(), `.${id}.${process.pid}.${Math.random().toString(36).slice(2)}.tmp`);
    try {
      await fs.promises.writeFile(tmp, text, { mode: 0o600 });
      await fs.promises.rename(tmp, file);
    } catch (e) { await fs.promises.rm(tmp, { force: true }).catch(() => {}); throw e; }
  },
  async remove(id) {
    refuseUserConfigInTests();
    await fs.promises.rm(path.join(dirOf(), `${id}${PART_EXT}`), { force: true });
  },
});
