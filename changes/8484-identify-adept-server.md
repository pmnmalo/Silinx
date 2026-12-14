In short:

- **Identify two Basys2 or Nexys2 boards on the local server:** their own serial numbers (the ones Digilent's tools show)
  are read with adepttool or djtgcfg, so Identify tells them apart, Show Sign signals the one asked and Program takes the
  stored one, with adepttool too.

In detail:

- **The Adept boards' serial numbers on the local server (#8484):** the system's USB listing gives a Digilent Adept device
  (1443:0007) no serial number; `server/adept-serials.js` fills them from adepttool (its `READ_SERIALS`, run by adepttool's Python: its
  boards' EEPROM serial numbers and their indexes, read only) or from `djtgcfg enum`, only when such a device is connected
  (`server/usb-devices.js` `listUsbDevices`). `core/bench-program.js` `toolBoard` picks an adepttool board by its index,
  so Identify works with adepttool (its refusal now names it among the tools it needs); a board adepttool did not list is
  refused among several.
