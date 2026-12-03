In short:

- **The open synthesis keeps fewer slices on the Spartan-3E again:** the mapping with the wider functions is kept for
  speed only when it gains more than the estimate's error. The ITC'99 b15 core is 7.5 % smaller again, and the SPI slave
  smaller and faster.

In detail:

- **The mapping with the wider functions: its slices paid for by its speed beyond the estimate's resolution (#6963):**
  since #6682 the estimate rated that mapping 8.8 to 9.4 % faster than the usual one on itc99-b15 and spi-fpga-slave,
  for 7.7 to 8.1 % more slices. DEPTH_RULE kept it, but it routed slower (b15 21.50 ns against 19.75, 1346 slices against
  1260; the SPI slave 5.35 ns and 16 slices against 4.66 and 14). Its MUXF5 pairs route longer than the estimate prices
  them. `WIDE_RULE` (silinx-fpga's synth-open.js) keeps it for speed only with the slices its gain beyond DEPTH_RULE's slack
  (2 %) pays for. Of 59 designs of the corpus, these two change: b15 1245 slices, the SPI slave 15 slices, 24 LUTs,
  4.92 ns. The same credit on every candidate was tried and dropped: vtr-sha and itc99-b21 were 3 to 4 % larger and
  slower. iwls05-usb-phy's growth since #6682 (122 LUTs, 106 flip-flops, where it had 114 and 96) is a trade: its state
  machines one-hot instead of as written, routed 3 % faster. The corpus records it.
