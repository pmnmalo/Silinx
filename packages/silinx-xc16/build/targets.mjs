// @silinx/xc16 (#11044): the devices the package's libraries are built for, each its own (the dsPIC33E's words are not all the
// PIC24F's, nor its cycles): what cc1 and as take, and the folder of dist/ its crt0, libgcc.a, libpic30.a, libc.a and libm.a go in.
import { DEVICES } from '../src/flags.js';

export const TARGETS = Object.entries(DEVICES).map(([name, d]) => ({
  name, family: d.family, lib: `sysroot/silinx/${d.lib}`,
  cc1: ['-mresource=/xc16/bin/c30_device.info', `-mcpu=${name}`, ...d.cc1], as: [`-p${name}`, '-mdfp=/xc16'],
}));
