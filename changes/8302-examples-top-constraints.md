In detail:

- **The examples' constraints files named after their tops (Fixes #8302, the maintainer's decision of 2026-12-13):** in
  `examples/`, each FPGA example's constraints file is its top's (`clock-fpga`'s `constraints/digital_clock.ucf`,
  `isqrt-fpga`'s `isqrt_top.ucf`, `lock-fpga`'s and `traffic-fpga`'s `top.ucf`, `micro80-fpga`'s `micro80_top.ucf`,
  `pong-fpga`'s `pong.ucf`, `stopwatch-fpga`'s `stopwatch.ucf`, `uart-fpga`'s `uart.ucf`, `vga-fpga`'s `vga.ucf`; blinky's,
  gates', selftest's and the multi-device examples' were already), so a project made from one has it as it is. Unset as
  Top Module leaves the constraints in the project (confirmed). docs/PROJECT.md states both; the tests that read the
  examples' files follow.
