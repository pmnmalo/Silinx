In short:

- Circuits: parts of your own with their own behaviour, as part packages (`.silinx-part.json`, data only, never code):
  drawn only, or a truth table simulated in Try it and in the circuit's VHDL and Verilog; in a project's `parts/` or
  your library (`~/.silinx/parts/`), through the MCP's `import_part`, `export_part`, `part_libraries`, `new_part` and
  `edit_part` (the circuit editor's Parts panel follows).

In detail:

- **Part packages, phase 1 (#6471, #6394):** `core/part-check.js` reads a package strictly (a fixed schema, unknown keys refused
  by name, each value matched to its grammar, the drawing rebuilt by the skins' SVG reader, `core/skin-svg.js`, whose
  reasons now name the drawing they read; 64 KB, 64 pins, 10 inputs and 1024 rows at most; a datasheet `https:` only;
  a table covering every combination once) and writes back only what passed. `core/part-package.js` makes a project's
  `parts/<id>.silinx-part.json` a part of its circuits (read with its KiCad parts by `useProjectParts`, each one checked
  again, a refused one said with its reason; its SHA-256 in its info): drawn only on a DIP or a pin header, or a truth
  table as a chip of the library's MSI kind, its model the table and its HDL a case on its inputs (the header says
  `by its truth table`), with no warnings in VHDL and Verilog. `core/part-library.js` keeps the user's library over a
  store (`server/part-library.js`: `~/.silinx/parts/`, one file a part, mode 600, links and other names left out; at
  most 200). MCP (`server/mcp-parts.js`): `import_part` takes a `.silinx-part.json` (`into: project` or `library`) or a
  library part (`user_part`), `export_part` writes one (`part`), `part_libraries` lists the library (`user: true`), and
  `new_part` and `edit_part` (`remove`) make, change and remove one; their results label the package's texts untrusted.
  SECURITY.md: "A part from outside". Docs: circuits ("Parts of your own"). Tests: part-check (the hostile packages),
  part-package (a table part simulated, its HDL compiled, elaborated and simulated in VHDL and in Verilog), part-library,
  mcp-parts; skin-svg, mcp, mcp-modules updated.
