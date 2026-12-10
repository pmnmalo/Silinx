// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// What a project's bench holds (#7892, Pedro: a project is what its bench holds; no kind of project asked, each question
// asked of the bench): a project read (server/projects.js, the browser edition's store, an import's, a link's) carries its
// bench's devices as `onBench` ([{ id, kind, board, type }], core/bench-shape.js benchDevices's), read from
// bench.circ.json and never written (core/project-defaults.js projectJsonText leaves it out). With no device on it the
// project has no flow, no Toolchain, no Design Summary, no Design Properties: its drawings and circuits simulated. A
// description read without its bench (a test's, one made in memory) is read as it says it is (a description of before,
// core/project-migrations.js describedShape; #7925 A3: no profile in memory). No bench read here (core/bench-shape.js withBenchDevices: this module light,
// on the start-up's path). Isomorphic module (browser + Node).
import { describedShape } from './project-migrations.js';

/** The field of a project read that holds its bench's devices (never written). */
export const ON_BENCH = 'onBench';

/** The devices on the project `pj`'s bench as it was read, or null (read without its bench). */
export const devicesOnBench = (pj) => (Array.isArray(pj?.[ON_BENCH]) ? pj[ON_BENCH] : null);

/** Whether the project `pj`'s bench holds no device (no FPGA, chip, processor board or instrument): its drawings and
 *  circuits only, no flow. */
export function noDevice(pj) {
  const d = devicesOnBench(pj);
  return d ? !d.length : describedShape(pj) === 'circuit';
}

/** Whether the project `pj`'s bench holds exactly one FPGA (a board's or a chip's) and nothing else: the device whose
 *  settings, Toolchain and programmer the project's own are (a multi-device project's are its nodes'). */
export function oneFpga(pj) {
  const d = devicesOnBench(pj);
  return d ? d.length === 1 && ['fpga', 'chip'].includes(d[0].kind) : describedShape(pj) === 'single';
}

/** Whether the project `pj`'s bench holds exactly one device (an FPGA, a chip or a processor board) and no instrument: a
 *  single device's, whose properties the project's Design Properties are (#7925 A3, as a single device was said). */
export function oneDevice(pj) {
  const d = devicesOnBench(pj);
  return d ? d.length === 1 && d[0].kind !== 'instrument' : ['single', 'mcu'].includes(describedShape(pj));
}

/** Whether the project `pj`'s bench holds several devices, or an instrument (#7925 A3, a multi-device project as it was
 *  said): its bench's System, its components' view. */
export function severalDevices(pj) {
  const d = devicesOnBench(pj);
  return d ? d.length > 1 || d.some((x) => x.kind === 'instrument') : describedShape(pj) === 'multi';
}

/** Whether the project `pj`'s devices are each in its folder (#7925, as core/bench-devices.js benchLoneOf reads the
 *  bench's text): its bench holds some device and not one FPGA alone whose sources sit apart from the devices' folders
 *  (the project holding its constraints file); read without its bench, whether it is said a processor board's or several. */
export function devicesApart(pj) {
  const d = devicesOnBench(pj);
  return d ? d.length > 0 && !(oneFpga(pj) && !!pj?.constraints) : ['mcu', 'multi'].includes(describedShape(pj));
}

/** Whether the project `pj` is a multi-device one as its machinery reads it (its System: core/project-system.js): its bench
 *  holding several devices, an instrument or a processor board (whose machinery is a System's, #5874); read without its
 *  bench, as its description says. */
export function systemOnBench(pj) {
  const d = devicesOnBench(pj);
  return d ? d.length > 1 || d.some((x) => x.kind === 'instrument' || x.kind === 'mcu') : ['mcu', 'multi'].includes(describedShape(pj));
}
