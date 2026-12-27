In short:

- **The dsPIC33's LCD takes what a real one would:** only a parallel port set to drive its R/W and its E writes on it; set
  otherwise it stays blank, and a warning says why.

In detail:

- **A device with a direction and an enable (#11227):** `pmp.attach`'s `rwE`, the Explorer 16/32's LCD's, on the dsPIC33's
  port: its cycles are those of Master Mode 1 with PTWREN, PTRDEN, WRSP and RDSP set. The PIC24's port is not changed.
