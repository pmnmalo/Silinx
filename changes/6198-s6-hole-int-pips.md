In detail:

- **The Atlys's switch boxes beside the XC6SLX45's hole (#6198):** the Silinx toolchain's bit database knows every PIP of
  the 32 INT tiles beside the die's hole (2256 of each tile's 3459 were unknown), checked byte for byte against ISE's
  bitgen; nextpnr's chip database takes them when the nextpnr-spartan fork's `SILINX_REF` pin moves to this change.
