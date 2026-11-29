In short:

- **The Lattice MachXO2 and MachXO3 in the Silinx toolchain (#6184):** their parts in New Project and Design Properties
  (the LCMXO2-640UHC and -1200HC / ZE, the LCMXO3L / LF-4300C and -6900C / E), built with Yosys, nextpnr-machxo2 and
  ecppack (Project Trellis), on the local server and in the browser edition, nextpnr-machxo2 downloaded on its first use. Two
  boards, drawn as they are in the Board Emulator: STEP's STEP-MXO2 V1.1 and Lattice's MachXO3LF Starter Kit (or the MachXO3L
  kit), each with a + VGA board; every example builds on both. Not programmed from Silinx yet (openFPGALoader loads the .bit).

In detail:

- **The MachXO2 and MachXO3, families of the Silinx toolchain (#6184, after #2302's measure):** `machxo2` and `machxo3` in
  the device database (`core/devices-machxo2.js`: the parts and packages of nextpnr-machxo2's two chip databases, the 1200
  and the 6900 dies, every part, package and speed tried; their resources from the data sheets' Table 1.1), FAMILY_INFO, the
  family profiles, the tool descriptors (`SILINX_MACHXO2`: no simulation models yet, no Configure Target Device), the server's
  and the browser's flows (YoWASP's `@yowasp/nextpnr-machxo2`, an optional peer of silinx-fpga like the other nextpnr
  packages, downloaded on first use: 38 MB; served lazily to the flow worker, the page's start-up unchanged), the registries'
  guard (each device's packages nextpnr-machxo2's). The boards (`core/boards-machxo.js`): the STEP-MXO2 V1.1 (LCMXO2-1200HC-4MG132C,
  from its schematic: its 25 MHz, LD1 / LD2, the RGB LEDs, K1 / K2; the examples' LEDs, 4 switches, buttons, display and UART on
  its DIP-40 header) and the MachXO3LF Starter Kit (from Lattice's EB95: the FT2232H's 12 MHz on C8, D9..D2, SW2, SW1; the
  examples' parts on its headers J6 and J8; its MachXO3L kit a variant), their + VGA boards, and their Board Emulator
  drawings (`emulator-step-mxo2.js`, `emulator-machxo3-sk.js`). An LPF's unknown I/O standard warned by the device's family's
  name (not the ECP5's); a TQFP's pins (TG100, TG144) checked as numbers. The MCP: `list_devices`, `set_design_properties`,
  `run_process`, `get_report` on them; a flow with no simulation models says it makes none (it said only the Spartan flows
  made them). NOTICE and THIRD-PARTY-NOTICES with the package. Tests: machxo2, examples-machxo2 (`MACHXO_TARGETS`: every
  example on both boards, sizes and timing in docs/TOOLCHAIN.md), mcp-machxo2, registries-agree, family-profile, devices,
  constraints-check, mcp-simulate-models, downloaded-packages, toolchain-boundary, docs; UI machxo2-device and emu-machxo
  (both interfaces, Portuguese).
