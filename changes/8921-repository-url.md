In detail:

- **The compiler packages' links on github.com (#8921):** the third-party notices' links to @silinx/avr-gcc,
  @silinx/msp430-gcc, @silinx/xc16 and Accellera's uvm-core named a mirror's host in place of github.com, as did those
  packages' package.json, whose `repository.url` npm's provenance check refused when @silinx/msp430-gcc 0.2.0 was
  published (E422). They now name github.com. Test: package-repository.
