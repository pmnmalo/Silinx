In short:

- Check Bench gives the right level for the pins of the Nexys A7, the Certus-NX Versa, the Tang Nano 4K, the DE2-115 and
  the OrangeCrab that are not at 3.3 V.

In detail:

- **The level of an FPGA board's pin in the bench's check (#9910):** a pin with an I/O standard of its own is read at it (the
  Nexys A7's SW8 and SW9 at 1.8 V, said 3.3 V), and Quartus's `2.5 V` and the ECP5's `SSTL135_I` at 2.5 V and 1.35 V. A pin
  whose standard is not given (the GateMate evaluation board's) has no level and is not compared, where 3.3 V was guessed.
  The warning of a 5 V output on such an input is in Portuguese too.
