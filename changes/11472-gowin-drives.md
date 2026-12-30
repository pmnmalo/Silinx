In short:

- On the Gowin boards, a drive the pin does not have is refused, with those it has, instead of becoming another one.

In detail:

- **A drive a Gowin pin does not have is refused (#11472):** on the Tang Nano boards and the Tang Primer 20K, a `DRIVE` the pin lacks at its
  I/O standard (24 mA at LVCMOS33 on some of the Tang Nano 9K's pins) was built as another drive, with no word. The bitstream's step now
  stops and names the pin's drives, as it does on the Tang Primer 25K. Test: gowin-drives.
