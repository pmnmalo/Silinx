// silinx-cortexm - the RP2350's double-precision coprocessor, the DCP (CP4; #7038, phase 3; the RP2350 datasheet's
// 3.6.2): the instruction the Pico SDK's runtime_init runs on every core that enables it (MRC p4, #0, Rt, c0, c0, #1:
// the DCP's state cleared, 0 read) is run; its arithmetic (the SDK's double-precision functions' canned sequences) is
// not emulated yet: such an instruction is said and is an undefined instruction's UsageFault, as a part without it
// would make it.
const h4 = (v) => v.toString(16).toUpperCase().padStart(4, '0');

/** CP4's instruction (exec32's coprocessor space): its cycles, or null (an undefined instruction). */
export function dcp(cpu, hw1, hw2) {
  if (hw1 === 0xee10 && (hw2 & 0x0fff) === 0x0430) {   // MRC p4, #0, Rt, c0, c0, #1
    const rt = hw2 >>> 12;
    if (rt === 15) cpu.n = cpu.z = cpu.c = cpu.v = 0; else cpu.r[rt] = 0;
    return 1;
  }
  cpu.say(`the double-precision coprocessor's (DCP, CP4) instruction 0x${h4(hw1)} 0x${h4(hw2)} is not emulated yet`, `dcp-${hw1}-${hw2}`);
  return null;
}
