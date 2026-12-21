// The examples isqrt to selftest in SystemVerilog on the Basys2-250 (#8034, phase 5): test/examples-sv-basys2-lib.mjs (gates
// to vga: test/examples-sv.test.js, #9257: each file within a test file's 15 minutes).
import { svExampleTests } from './examples-sv-basys2-lib.mjs';

svExampleTests(['isqrt-fpga', 'uart-fpga', 'micro80-fpga', 'lock-fpga', 'selftest-fpga']);
