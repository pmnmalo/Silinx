In detail:

- **The LUTs' names in the Spartan-6's XDL (#12017):** one signal passed through two LUTs of a slice gave both the same name, and ISE's
  `xdl -xdl2ncd` refused the file ("Cannot continue: 'X'"). The second name now has its position's letter. The bitstream and every other
  name are as before. Tests: s6-xdl.
