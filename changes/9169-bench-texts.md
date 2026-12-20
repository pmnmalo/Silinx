In short:

- **Check Bench and the examples, said right:** a bench's devices counted without the bench itself, an assembly
  program said to be assembly, each multi-device example its own boards, an imported bench its devices.

In detail:

- **The bench's texts (#9169):** the MCP's Check Bench (`check_drawing` on the bench) counts the bench's devices without
  its own circuit ("2 devices, 1 cable" for uart-fpga-pico, 3 before) and says a microcontroller's firmware built from an
  assembly program (`uno/i2c.asm`) "in assembly", no longer "in C"; `list_examples` names each multi-device example's boards
  ("the Arduino Uno uno and the Digilent Basys2 fpga", "the Digilent Basys2 sender and the Digilent Nexys2 receiver"), its data
  their `devices`, no longer "FPGA and microcontroller boards" for every one; `import_project` of a bench of several devices
  says its devices, no longer a single FPGA's top, board and device.
