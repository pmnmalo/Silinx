// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// What a project's bench holds (#7892, Pedro: a project is what its bench holds; no kind of project asked, each question
// asked of the bench): a project read (server/projects.js, the browser edition's store, an import's, a link's) carries its
// bench's devices as `onBench` ([{ id, kind, board, type }], core/bench-shape.js benchDevices's), read from
// bench.circ.json and never written (core/project-defaults.js projectJsonText leaves it out). With no device on it the
// project has no flow, no Toolchain, no Design Summary, no Design Properties: its drawings and circuits simulated. A
// description read without its bench (one made in memory, a project not migrated yet) is one FPGA's, the default (#7925 A:
// no stored kind or profile read, only the migration reads one: core/project-migrations.js describedShape). No bench read here (core/bench-shape.js withBenchDevices: this module light,
// on the start-up's path). The messages of a project with no device on its bench, and whether a path is its bench alone
// (core/project-kind.js's before, #7892). Isomorphic module (browser + Node).

import { BENCH_PATH } from './bench-doc.js';

/** The field of a project read that holds its bench's devices (never written). */
export const ON_BENCH = 'onBench';

/** The devices on the project `pj`'s bench as it was read, or null (read without its bench). */
export const devicesOnBench = (pj) => (Array.isArray(pj?.[ON_BENCH]) ? pj[ON_BENCH] : null);

/** The name of the device `d` of that list, its folder's: its part's label, else its id. */
export const deviceName = (d) => d.name ?? d.id;

/** Whether the project `pj`'s bench holds no device (no FPGA, chip, processor board or instrument): its drawings and
 *  circuits only, no flow. */
export function noDevice(pj) {
  const d = devicesOnBench(pj);
  return !!d && !d.length;
}

/** Whether the project `pj`'s bench holds exactly one FPGA (a board's or a chip's) and nothing else: the device whose
 *  settings, Toolchain and programmer the project's own are (a multi-device project's are its nodes'). */
export function oneFpga(pj) {
  const d = devicesOnBench(pj);
  return d ? d.length === 1 && ['fpga', 'chip'].includes(d[0].kind) : true;
}

/** Whether the project `pj`'s bench holds exactly one device (an FPGA, a chip or a processor board) and no instrument: a
 *  single device's, whose properties the project's Design Properties are (#7925 A3, as a single device was said). */
export function oneDevice(pj) {
  const d = devicesOnBench(pj);
  return d ? d.length === 1 && d[0].kind !== 'instrument' : true;
}

/** Whether the project `pj`'s bench holds several devices, or an instrument (#7925 A3, a multi-device project as it was
 *  said): its bench's System, its components' view. */
export function severalDevices(pj) {
  const d = devicesOnBench(pj);
  return !!d && (d.length > 1 || d.some((x) => x.kind === 'instrument'));
}

/** Whether the project `pj`'s devices are each in its folder (#7925, as core/bench-devices.js benchLoneOf reads the
 *  bench's text): its bench holds some device and not one FPGA alone whose sources sit apart from the devices' folders
 *  (the project holding its constraints file); read without its bench, not (one FPGA's). */
export function devicesApart(pj) {
  const d = devicesOnBench(pj);
  return !!d && d.length > 0 && !(oneFpga(pj) && !!pj?.constraints);
}

/** Whether the project `pj` is a multi-device one as its machinery reads it (its System: core/project-bench-model.js): its bench
 *  holding several devices, an instrument or a processor board (whose machinery is a System's, #5874); read without its
 *  bench, not (one FPGA's). */
export function systemOnBench(pj) {
  const d = devicesOnBench(pj);
  return !!d && (d.length > 1 || d.some((x) => x.kind === 'instrument' || x.kind === 'mcu'));
}

// (a Zynq device's PL top written by Silinx, #4688, #9245, #9683: here, light, for the start-up's pages; core/zynq-ps-map.js's)
/** The top Silinx builds for a device with a PS–PL register map, a function in the PL or EMIO lines: its module's, `<module>_zynq`. */
export const psTopName = (module) => `${module}_zynq`;
/** Whether the device `d` (a bench's node, or a project read: its one device's `psMap`, `psFn` and `psEmio`, its part's) is built from
 *  the top Silinx writes. */
export const psTopped = (d) => !!d && (!!d.psMap || !!d.psFn || Object.keys(d.psEmio ?? {}).length > 0);
/** Whether the FPGA node `n` is complete with no module of its own (#9657): a Zynq's PS's program on its board's pins over EMIO
 *  lines (its function in the PL too), its PL Silinx's top alone. Not with a register map: its registers are a module's ports. */
export const psAlone = (n) => !!n && !n.module && !!n.ps && !n.psMap && Object.keys(n.psEmio ?? {}).length > 0;
/** What such a device's top is named after: its program's folder, the device's (zybo of zybo/ps/main.c), with no __ and no
 *  last _, which a device may have and VHDL refuses in `<name>_zynq` (cpu_: cpu_zynq). */
export const psAloneName = (n) => (/^([A-Za-z]\w*)\/ps\//.exec(String(n?.ps ?? ''))?.[1] ?? 'fpga').replace(/_+/g, '_').replace(/_$/, '');
/** The top the project `pj` is built from, its build's files' name (build/<top>.bit): Silinx's (its one device's with no
 *  module of its own too, #9657), else its own; none, nothing to build. */
export const builtTop = (pj) => (pj?.top ? (psTopped(pj) ? psTopName(pj.top) : pj.top)
  : devicesOnBench(pj) && oneFpga(pj) && psAlone(pj) ? psTopName(psAloneName(pj)) : pj?.top);
/** What the project `pj`'s flow implements, or none: its top module, else Silinx's top of its one device with no module (#9657). */
export const flowTop = (pj) => pj?.top || builtTop(pj);

/** What the project `pj`'s bench holds, as Open Project's list says it (#7925, the maintainer's decision: no type of
 *  project shown): 'no device', the board of its one device (its own board else), or 'N devices'; read without its
 *  bench, its board ('' with none). */
export function benchHoldsText(pj) {
  const d = devicesOnBench(pj);
  if (!d) return pj?.board || '';
  if (!d.length) return 'no device';
  return d.length === 1 ? d[0].board || pj?.board || '' : `${d.length} devices`;
}

/** Whether `path` is the bench of the project `pj` when it is no multi-device project (#6834: a Circuit project's, an FPGA Board
 *  project's, core/project-bench.js): a drawing alone, neither a module of its design nor made into HDL (a System
 *  project's is its System's). */
export const ownBench = (pj, path) => path === BENCH_PATH && !!pj && !systemOnBench(pj);
/** The messages (the interface's console and dialogs and the MCP server's results say the same). */
export const DESIGN_ONLY_MESSAGES = {
  ise: name => `the project '${name}' has no device on its bench: it is exported as a Silinx project, not as an ISE project`,
  flow: name => `the project '${name}' has no device on its bench: place a board or a device on it to implement or program it`,
};
