// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// silinx.json's migrations (#5907, core/doc-envelope.js's chain for the project description): each takes a description
// of version n to n + 1, small and pure (a new object), with no imports (the registry's). Version 2: what a project is
// written once, as its profile (logic, fpga, embedded, system; out of silinx.json since format 6,
// #7925: its bench says what it is), never as the old `kind` ('design': Digital Logic; 'system': System; none: FPGA) beside it;
// `files` a list.

const PROFILES = ['logic', 'fpga', 'embedded', 'system'];

/** What a description of before says its project is (its `profile`, versions 2 to 5; its `kind`, version 1), read only when
 *  its bench is not (a project of before opened before its bench is read, one made in memory before its bench is written,
 *  #7925 A3: no profile in memory since): circuit (Digital Logic), single (FPGA, the default), mcu (a System's profile with
 *  its board named: a processor board's) or multi. */
export function describedShape(pj) {
  const p = PROFILES.includes(pj?.profile) ? pj.profile : pj?.kind === 'design' ? 'logic' : pj?.kind === 'system' ? 'system' : 'fpga';
  return p === 'logic' ? 'circuit' : p === 'fpga' ? 'single' : pj?.board ? 'mcu' : 'multi';
}

/** A description of version 1 as version 2: its profile written (its own, else its kind's), its kind gone, its files a
 *  list. */
export function projectV1toV2(pj) {
  const out = { ...pj };
  const profile = PROFILES.includes(out.profile) ? out.profile : out.kind === 'design' ? 'logic' : out.kind === 'system' ? 'system' : 'fpga';
  delete out.kind;
  out.profile = profile;
  if (!Array.isArray(out.files)) out.files = [];
  return out;
}

/** A description of version 2 as version 3 (#7191): as it is. Format 3 keeps a single device's settings (its top,
 *  constraints, language, VHDL standard) on its bench part, which a description alone cannot reach: the stores move them
 *  there on its first save (core/device-settings.js benchFromProject), a version of the project kept first; read as they
 *  are till then. */
export const projectV2toV3 = (pj) => ({ ...pj });

/** A description of version 3 as version 4 (#7426, the two scopes' phase A): as it is. Format 4's root is the project's:
 *  its bench at the root (bench.circ.json), its src/ and sim/ the bench's, lib/ the Library, one folder per device; a
 *  description alone cannot move files: the project's opening does (core/project-open.js), by the version stored. */
export const projectV3toV4 = (pj) => ({ ...pj });

/** A description of version 4 as version 5 (#7892, the bench the truth): as it is. Format 5 keeps a single device's board,
 *  device (its speed grade) and Zynq PS on its bench part too (core/device-settings.js DEVICE_FIELDS), which a description
 *  alone cannot reach: the project's opening moves them (core/project-open.js), its version kept first. */
export const projectV4toV5 = (pj) => ({ ...pj });

/** A description of version 5 as version 6 (#7925, the project what its bench holds): as it is. Format 6's silinx.json has no
 *  top, profile, board nor device: they are read from its bench (core/device-settings.js projectFromBench), which a
 *  description alone cannot reach: the project's opening writes it so (core/project-open.js), its version kept first, the
 *  bench's kept where they differ; read as they are till then. */
export const projectV5toV6 = (pj) => ({ ...pj });

/** A description of version 6 as version 7 (#8302, a constraints file per device and top module): as it is. Format 7's FPGA
 *  devices have their constraints files named after their tops (`basys2/constraints/<top>.ucf`), which a description alone
 *  cannot reach: the project's opening renames them once (core/project-open.js constraintsStep), its version kept first; a
 *  file renamed by hand afterwards stays as it is. */
export const projectV6toV7 = (pj) => ({ ...pj });
