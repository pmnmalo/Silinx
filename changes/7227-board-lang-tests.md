In detail:

- **The boards' bench UI tests expect the language a placed board takes (#7227):** since #7213 an FPGA board placed on a
  bench carries its kind's default language on its part (`lang: 'vhdl'`); seven UI tests of the boards' parts
  (tangnano4k, tangprimer-bench, realdigital-bench, upduino, orangecrab, tangnano1k, colorlight-i5) expect it.
