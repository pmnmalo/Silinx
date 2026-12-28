In short:

- Gowin boards: an instantiated block RAM or ROM keeps its initial values when `INIT_RAM_00` is not among them; it started empty.

In detail:

- **A Gowin block RAM's initial values with no `INIT_RAM_00` (#11453):** the packer wrote none of a block's `INIT_RAM_xx` when
  `INIT_RAM_00` was left out, with no warning, as Apicula 0.32's does; any of them is enough now, the ones left out 0. Test:
  gowin-bsram-init, the memory's words read back from the `.fs`.
