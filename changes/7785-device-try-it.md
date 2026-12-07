In short:

- A device's **Try it** runs it on its board: an FPGA's top module, a microcontroller's program with its bench; in the
  device's row's menu, its models (RTL, Post-Synthesis…) under it in the Processes.

In detail:

- **A device's Try it on its board (part of #7785):** Try it becomes the one way to run anything, and runs what it is
  started on; a device's row's Try it (its menu in the Design pane, a single device project's too, and the Processes of
  a bench's device) runs the device on its board, as Emulate and Emulate Node did: an FPGA's top on the Board Emulator's
  view (a single device project) or the bench's emulator with that node alone, a microcontroller's program with its bench
  (web/js/device-try.js). An FPGA's models under its Try it (Behavioral Model (RTL), the toolchain's Post-Synthesis,
  Post-Translate, Post-Map and Post-Place & Route). The views titled Try it, their warnings named by the device; what ran
  said in the console; in Portuguese. A node's Try it no longer opens its program or its top's drawing (each its editor's
  Try it); a circuit node's still opens its circuit's. Emulate's rows stay until Try it has replaced them all. Test:
  device-try (UI, replacing node-try), the device menus' and the Processes' lists.
