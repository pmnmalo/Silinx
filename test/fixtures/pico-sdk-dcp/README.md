# The Pico SDK's sequences for the RP2350's double-precision coprocessor

`dcp_instr.inc.S` (each instruction's encoding, as an assembler macro) and `dcp_canned.inc.S` (the instruction sequences that
add, subtract, multiply, divide, take a square root, compare and convert), as they are in the Raspberry Pi Pico SDK 2.2.0
(`src/rp2_common/hardware_dcp/include/hardware/`, https://github.com/raspberrypi/pico-sdk): Copyright (c) 2020 Raspberry Pi
(Trading) Ltd., BSD-3-Clause ([LICENSE.TXT](LICENSE.TXT)). Only `test/rp2350-dcp.test.js` uses them (#11444); they are not
shipped with Silinx.
