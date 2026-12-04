// Convert to Schematic (editable) of every module of the micro80 example (#225), its testbench too: schematics whose
// generated HDL behaves as the module did, as test/hdl-to-sch.test.js does for the other examples (#7158: a file of its
// own, the light8080's the longest, each file within a test file's 15 minutes).
import { exampleConversionTests } from './hdl-to-sch-lib.mjs';

exampleConversionTests(['micro80-fpga']);
