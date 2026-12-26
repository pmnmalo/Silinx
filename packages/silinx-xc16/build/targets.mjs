// @silinx/xc16 (#11044): the devices the package's libraries are built for, each its own (the dsPIC33E's words are not all the
// PIC24F's, nor its cycles): what cc1 and as take (as for crt0 too), and the folder of dist/ its crt0, libgcc.a, libpic30.a, libc.a and libm.a go in.
import { DEVICES } from '../src/flags.js';

export const TARGETS = Object.entries(DEVICES).map(([name, d]) => ({
  name, family: d.family, lib: `sysroot/silinx/${d.lib}`,
  cc1: ['-mresource=/xc16/bin/c30_device.info', `-mcpu=${name}`, ...d.cc1], as: [`-p${name}`, '-mdfp=/xc16'],
  // (the stack below 0x8000: gen-runtime.mjs's crt0)
  crt0: d.family === '33E' ? ['--defsym', 'STACK_LIMIT=0x7ff0'] : [],
}));
