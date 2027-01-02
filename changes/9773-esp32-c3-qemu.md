In short:

- **An ESP32-C3's real firmware in QEMU:** an ESP32-C3-DevKitM-1 of the bench runs its flash image in Espressif's QEMU on the
  local server, as an ESP32 DevKitC does, once you installed that QEMU (`idf_tools.py install qemu-riscv32`).

In detail:

- **The ESP32-C3 in QEMU (#9773):** the board's row says its machine (`core/boards-mcu.js`), the server its program and its
  arguments (`server/qemu-machines.js`); chosen in its Properties or by the MCP's `set_process_properties`. Tried by hand with
  Espressif's QEMU, release 20261109, and MicroPython 1.29. The warning for an older release stays the ESP32's: the C3's QEMU has
  another interrupt controller.
- **Not the ESP32-S3:** its machine in that QEMU has no ADC, and MicroPython's firmware waits for one as it starts, for ever.
- **The browser edition's warning** of a device set to QEMU says that the project's program is simulated: a C3's may be in C.
