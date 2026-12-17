In short:

- SystemVerilog covergroups in test benches: coverpoints and their bins, sampled at an event or by `sample()`, with their coverage in the Coverage report.

In detail:

- **SystemVerilog functional coverage, its first part (#8829, phase 5 of #8664):**
  - A `covergroup` in a module, a program or a file is sampled at its event, or by `sample()`, `with function sample(…)` taking arguments.
  - A `coverpoint` (labelled or not, with `iff`) sorts the values into its bins: values and ranges, arrays of bins (`b[]`, `b[N]`), `default`, `ignore_bins`, and `illegal_bins` (an error in the log when hit). With no bins, it makes automatic ones.
  - The options `at_least`, `auto_bin_max`, `weight`, `goal`, `per_instance` and `comment` are read.
  - `get_inst_coverage()`, `get_coverage()`, `$get_coverage()`, `start()` and `stop()` are supported.
  - The Coverage report lists each covergroup with its coverpoints' bins. Its totals and summary add the covergroup bins, and it warns of the bins never hit. The MCP's `simulate` returns them too.
  - Crosses, transition and wildcard bins, covergroup arguments and covergroups in a class are each an error that says they are not supported yet.
  - Synthesis refuses a covergroup, and any class's handle.
