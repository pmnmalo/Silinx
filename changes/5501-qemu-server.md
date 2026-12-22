In detail:

- **The local server's part for bench devices whose engine is QEMU (#5501):** a QEMU the user installed (Espressif's for
  the ESP32) is found, started for a trusted project's device with arguments of a fixed table, its serial port's bytes
  carried both ways, its state read and changed over QMP, and ended with the bench or with the server, however that ends.
  No network, no TCP port, images never written. No device offers it yet: nothing changes in the interface. Tested with a
  small program that speaks QEMU's protocol, not with a real QEMU.
