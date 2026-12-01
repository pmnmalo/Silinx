In detail:

- **The XC6SLX45's switch boxes beside the die's hole (#6198):** the 32 INT tiles there (INT_TERM, INT_TERM_BRK) name four
  wire families `INT_TERM_LOGICIN_Bk`, `INT_TERM_LOGICOUTk`, `INT_TERM_CLKk` and `INT_TERM_SRk`; without the prefix their
  PIPs are the INT switch box's, and the clock-break row's INT_BRK's. `pipLookup` (`fpga/s6/bitgen-pips.js`) reads them
  so, and `knownPipS6` knows all 3459 PIPs of each tile (2256 were unknown, left out of nextpnr's chip database).
  Checked against ISE's bitgen: 24 designs holding every one of those PIPs in two tiles, byte-identical
  (`research/s6/gen-pipprobe6.mjs --term`, `check-bitgen6.mjs --record`, `research/s6/measured/term-pips.json`).
- **The XC6SLX45's top clock row bits in any design (#6198):** ISE's bitgen sets 8 bits of its HCLK word (bit 527,
  minors 16 to 19 of two columns) in any design with an instance, not only with a pad: `bitstreamS6` writes them so
  (the flow's designs, which have pads, are unchanged).
