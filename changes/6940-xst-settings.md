In short:

- Toolchain Settings no longer presents Xilinx ISE as a toolchain: its menu item is "Toolchain Settings…", its Installed
  tools say what ISE still does (a device description Silinx does not ship, iMPACT), and the start-up line is the Silinx
  toolchain's, never "ISE not available".

In detail:

- **Toolchain Settings after XST (#6940):** the menu item (Tools and the toolbar's ⚙) is "Toolchain Settings…", no longer
  "(ISE / Programmers)". Installed tools opens with what Xilinx ISE still does, ISE no toolchain since #6940: it builds the
  description of a Spartan-3E or Spartan-6 device that Silinx does not ship, and runs iMPACT. How it runs (local, docker,
  ssh) and its status stay, as the Vivado and Quartus flows share its Docker and SSH settings. The browser edition's text
  names AMD Vivado and Intel Quartus Prime alone. The start-up line is the Silinx toolchain's (the server's new `silinx`
  status, server/toolchain.js), whatever the old global mode said: a computer whose ISE was not found got the warning
  "Toolchain: ISE not available" at every start. MCP: toolchain_info's text starts with the same line, then how ISE runs,
  "no toolchain" (its data's new `silinx`). Translations: the hint and the browser edition's text; the old line's Portuguese pattern gone. Tests: mcp-board-target,
  i18n-templates, UI toolchain-settings (English and Portuguese), UI app (the late start-up line), UI phone (the start-up
  warnings), the menu's new label in the UI tests and mcp-parity.
