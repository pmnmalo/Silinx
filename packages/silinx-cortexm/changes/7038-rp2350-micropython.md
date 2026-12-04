In short:

- The RP2350 runs MicroPython's own firmware for the Pico 2 to its REPL, on its USB serial port.

In detail:

- **The RP2350's USB and MicroPython (#7038, phase 3):**
  - the USB controller in device mode (`src/rp2350-usb.js`), with a computer's CDC serial port on its bus
    (`src/rp2350-usb-host.js`: the enumeration, the port opened with DTR, `usbHost.onData`, `usbHost.write`);
  - the DCP's initialisation (`src/rp2350-dcp.js`), its other instructions said not emulated;
  - the boot ROM as the Pico SDK 2.0 finds it: `rom_table_lookup` at 0x18 too, USBCTRL out of reset;
  - a write to the ROM has no effect (TinyUSB's EP0 writes its NULL control register's);
  - an older picotool's RP2350-E10 UF2 block, with no extension, ignored.
