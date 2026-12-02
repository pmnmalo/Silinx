In detail:

- **An LPF keeps a board pin's I/O standard (#6639):** `boardConstraintsText` writes `IOBUF PORT "<port>" IO_TYPE=<standard>`
  for a board's pin whose standard is not LVCMOS33 (nextpnr-ecp5's default), as a CST has its pins' standards: the
  OrangeCrab's button on its DDR3's 1.35 V bank (SSTL135_I). The other boards' LPFs are unchanged (their pins are all
  LVCMOS33).
