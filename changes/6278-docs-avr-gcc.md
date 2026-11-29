In detail:

- **The docs on an Arduino's Compile Firmware (#6278):** docs/user/en/modes.md, docs/SYSTEMS.md and `run_process`'s
  description said arduino-cli builds a sketch; since #5934 Silinx's avr-gcc in WebAssembly does, arduino-cli when
  config.json names it.
- **Small mismatches between the docs and the code (#6280):** docs/SYSTEMS.md named an MCP `program_node` (it is
  `program_board` with `node`); `silinx help` lacked `silinx grade --annotations`; ONBOARDING.md's map and
  docs/ARCHITECTURE.md's layers name every workspace package; CLAUDE.md's releases have @silinx/avr-gcc's; silinx-fpga's
  description and README name GateMate (and Cyclone V, experimental); NOTICE's "the the".
