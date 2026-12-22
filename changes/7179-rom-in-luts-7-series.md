In short:

- **ROMs in LUTs on the 7-series and the Spartan-6:** a ROM asked for in LUTs (`rom_style "distributed"`) takes far fewer of them:
  light8080 with its microcode ROM so, 286 LUTs instead of 539 on the 7-series.

In detail:

- **A ROM in LUTs mapped apart from the logic around it on the 7-series and the Spartan-6 (#7179):** see the toolchain's changelog.
