In short:

- **Every device's chip on the bench:** a project with no board on a Spartan-7 (the XC7S6 among them), a Zynq, a Virtex, a
  large Artix-7 or Kintex-7, the ECP5 in TQFP144, the GateMate, the iCE40 LP1K in SWG16 or an Intel device has its chip
  on its bench too.

In detail:

- **A chip part for every package (#6901):** 73 of the device database's 274 device and package pairs had no chip part
  (#6840): core/circuit-parts.js packageForm reads the Spartan-7's CPGA, CSGA, FTGB and FGGA, the 7-series' and Zynq's
  CLG, SBG, FBG and FFG, the Virtex's FF and SF, the GateMate's FBGA, Intel's F484 as ball grids, the ECP5's TQFP144 as
  a QFP, a suffix after the count left out (the iCE40's SWG16TR: its tape and reel), and Intel's F17, F23, F29, F31 and
  U23 by their body's size (256, 484, 780, 896 and 672 balls). Every pair has its chip now, and so its circuit around it
  with no board (#6898). Tests: circuit-chip (every pair of the database, its pins' count and names; the grids), UI
  circuit-chip (new: the XC7S6 CPGA196, the EP4CE22 F17; fails on the old code).
