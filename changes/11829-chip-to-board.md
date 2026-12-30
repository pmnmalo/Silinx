In short:

- **A device on its own chip can be changed for a board again:** Change… stopped with an internal error when the device was alone on its bench and had a constraints file.

In detail:

- **Change… from a device's own chip to a board (#11829):** its ports get the board's pins by Auto-assign from Board, as a new project's. So does a port on a pin that no part of the old board has. In both cases Change… and the MCP server's `change_device` stopped with "Cannot read properties of null (reading 'res')".
