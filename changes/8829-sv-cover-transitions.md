In short:

- SystemVerilog covergroups' transition bins, wildcard bins and the remaining options.

In detail:

- **SystemVerilog functional coverage, its third part (#8829, phase 5 of #8664):**
  - Transition bins count sequences of a coverpoint's samples: `(1 => 2 => 3), (4 => 5)`, `v [* n]` and `v [* n:m]` repeated values, `t[]` one bin per transition, and `ignore_bins` and `illegal_bins` transitions.
  - `wildcard bins` match a constant's bits, its x, z and ? bits matching any bit.
  - More options are read: `option.detect_overlap` warns of bins with a value in common, `option.name`, `cross_num_print_missing` and `get_inst_coverage`. Also `type_option.weight`, `goal`, `comment` and `merge_instances`.
  - `get_coverage()` and the Coverage report's covergroup coverage are the mean of the instances' coverages, as IEEE says; with `type_option.merge_instances = 1`, the coverage of their merged bins. `$get_coverage()` weights each covergroup by its `type_option.weight`.
