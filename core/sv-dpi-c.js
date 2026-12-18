// Silinx - SystemVerilog's DPI on the project's C (#8852, #8664 phase 7): the simulation's option dpi
// (packages/silinx-hdl/src/sv-dpi.js), the C functions an imported function names (import "DPI-C" function int add(int a,
// int b);) found in the project's C files (.c, not build/'s; its headers, .h, for their #include) and run by Silinx's C
// interpreter (core/c-interp.js's dpiMachine), each file's globals kept from call to call for the run. Isomorphic.
import { dpiMachine } from './c-interp.js';

const C = /\.c$/i, H = /\.(h|hh|hpp)$/i, BUILD = /^build\//;
// (IEEE 1800-2017 Annex I's svdpi.h, the part the DPI takes: its types, sv_0…sv_x, the open arrays' functions of one
// dimension (core/c-interp.js's svdpiCall); a project's own svdpi.h is read instead, #8852 part 3)
const SVDPI_H = `#ifndef INCLUDED_SVDPI
#define INCLUDED_SVDPI
typedef unsigned char svBit;
typedef unsigned char svLogic;
typedef unsigned int svBitVecVal;
typedef struct { unsigned int aval; unsigned int bval; } svLogicVecVal;
typedef void *svOpenArrayHandle;
#define sv_0 0
#define sv_1 1
#define sv_z 2
#define sv_x 3
#define SV_PACKED_DATA_NELEMS(WIDTH) (((WIDTH) + 31) >> 5)
int svDimensions(const svOpenArrayHandle h);
int svSize(const svOpenArrayHandle h, int d);
int svLow(const svOpenArrayHandle h, int d);
int svHigh(const svOpenArrayHandle h, int d);
int svLeft(const svOpenArrayHandle h, int d);
int svRight(const svOpenArrayHandle h, int d);
int svIncrement(const svOpenArrayHandle h, int d);
void *svGetArrayPtr(const svOpenArrayHandle h);
void *svGetArrElemPtr1(const svOpenArrayHandle h, int indx1);
#endif
`;

/** The DPI of a run whose files (Map path -> text, the simulation's) hold the project's C: { call, reset }; null when
 *  there is no C file. */
export function dpiEngine(files) {
  const all = [...(files ?? new Map())].filter(([p, t]) => typeof t === 'string' && !BUILD.test(p));
  const cs = all.filter(([p]) => C.test(p));
  if (!cs.length) return null;
  const headers = Object.fromEntries(all.filter(([p]) => H.test(p)));
  if (!Object.keys(headers).some((k) => k.split('/').pop() === 'svdpi.h')) headers['svdpi.h'] = SVDPI_H;
  let machines = null;
  const load = () => (machines ??= cs.map(([path, text]) => ({ path, m: dpiMachine(text, { file: path, headers }) })));
  return {
    /** The C function `name` called with args (an output's { out, value }), the SystemVerilog functions it may call
     *  exports (Map(name -> function)): { value, outs, output, error }. */
    call(name, args, exports = null) {
      const found = load().filter((x) => x.m.has(name));
      if (found.length > 1) return { error: `the C function ${name} is defined in two files, ${found.map((x) => x.path).join(' and ')}` };
      if (found.length) return found[0].m.call(name, args, exports);
      const bad = load().find((x) => x.m.diagnostics.some((d) => d.severity === 'error'));
      const first = bad?.m.diagnostics.find((d) => d.severity === 'error');
      return { error: `no C file of the project defines ${name}()${bad ? `: ${bad.path} has errors (line ${first.line}: ${first.message})` : ''}` };
    },
    /** A new run: the C files' globals as they start. */
    reset() { machines = null; },
  };
}
