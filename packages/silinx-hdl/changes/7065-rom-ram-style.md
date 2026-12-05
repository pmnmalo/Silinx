In detail:

- **A memory's rom_style and ram_style (#7065):** VHDL's attribute specifications parsed (`attrspec`), a signal's
  rom_style and ram_style elaborated (elab-instance.js), Verilog's attribute instances kept on the next token and a
  declaration's (`attrs`), and written on the memory's declaration of the synthesis input; a ROM's "distributed" as
  "logic".
