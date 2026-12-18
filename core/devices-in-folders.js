// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// Whether a project's devices are in folders of their own (core/project-kind.js's before, #7892; a module of its own:
// core/project-devices.js is imported by source-types.js's own imports). Isomorphic module (browser + Node).
import { systemsOn } from './build-channel.js';
import { systemOnBench } from './project-devices.js';
import { benchLoneOf } from './bench-devices.js';
import { deviceKind } from './source-types.js';

/** Whether the project `pj`'s devices are in folders of their own (a bench of several devices), by what its bench holds
 *  (#7925): `viewed` { files, texts }, its file tree and the texts of its bench (web/js/design-bench.js's). */
export function devicesInFoldersOf(pj, viewed) {
  if (!systemsOn()) return false;
  const lone = benchLoneOf(pj, viewed);
  return lone === undefined || (lone && deviceKind(lone) === 'design') ? systemOnBench(pj) : lone === null;
}
