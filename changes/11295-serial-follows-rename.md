In short:

- **A device's board follows it:** a device of the bench that is renamed is still programmed on its own board, never on that
  of another device that had its new name before.

In detail:

- **The boards' serial numbers (#11295):** this computer keeps the USB serial number of each device's board by the device's
  name, and a rename left it there: with two boards of one kind, a device given the name another had before was matched to
  the other's board, and Program would have written its design on it. The serial number, or its being forgotten, now follows
  the device as its build does, and goes when the device is removed; in the local server and in the browser edition.
