In detail:

- **The DCM tiles' other 1,223 routing switches added to the Spartan-3E bit database (#10380):** those into a DCM's clock, reset and
  phase shift inputs and from its LOCKED, PSDONE and STATUS outputs, measured on 42 designs with ISE. The router left them out;
  no design got a wrong bitstream. nextpnr uses them once its chip databases are built from this version. The four chips'
  measured descriptions are rebuilt with them.
