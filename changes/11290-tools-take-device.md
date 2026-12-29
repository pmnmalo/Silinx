In detail:

- **The MCP's tools take a device by its name in the same way, alone on its bench or beside others (#11290):** `run_process`, `get_report`,
  `set_top`, `unset_top` and `timing_paths` take the name of an FPGA alone, which they refused (two of them saying that the bench had no
  device); `bitstream_info`, `toolchain_info` and `constraints_wizard` have `node`, for a device of several; `set_process_properties` takes a
  family's property (`xc7_seeds`, `s6_map`) when a device of the bench has it. Every one refuses a name that no device has, `check_syntax`
  and `simulate` too, which accepted it.
- **`run_process build` of many devices keeps its last lines:** a long result is cut in its middle, not at its end, which says how many were
  built and which failed.
