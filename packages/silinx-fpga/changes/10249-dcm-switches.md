In detail:

- **Two DCM switches added to the Spartan-3E bit database (#10249):** the top left DCM's CLKIN from global line 0 and the bottom
  left DCM's LOCKED on its output line 0, measured with ISE. They were unknown, so the router left them out; no design got a
  wrong bitstream. nextpnr uses them once its chip databases are built from this version. The
  XC3S250E's, XC3S500E's and XC3S1200E's measured descriptions are rebuilt with them.
