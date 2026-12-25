In short:

- The MCP server renames a signal, port, constant or type of an HDL source everywhere, as the editor's *Rename Symbol…*.

In detail:

- **`rename_symbol` (#10605):** a name of a VHDL or Verilog source renamed everywhere it means the same object, a port in its
  module's instances and a package's declaration in the files that use it too, with the editor's refusals; a version of the
  project is kept first. The HDL editor's F2 and the tool use one function (`core/rename-symbol.js`). The text editor's right-click
  menu is in the table of what the interface and the MCP server both do, and its test walks it.
