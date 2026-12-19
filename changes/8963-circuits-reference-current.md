In detail:

- **circuits-reference.md says what circuits do now (#8963):** a circuit is the bench's own modules' or the Library's,
  and a circuit of the bench has no HDL file, target language, language badge nor HDL test bench (#8219), so the
  generated HDL, its regeneration, its SSim test bench and `generatedFile` are a Library circuit's; no project kinds nor
  modes (a project is what its bench holds); the counts as the code has them (the boards, the KiCad parts, 220 and 29,
  the ICs and parts exported, the breadboards' holes, the status line's text); the toolbar's Components and Mirror
  buttons, the file format's other fields and the MCP's other operations; the drawing merge and the live editing of
  circuits, done (#4203). No behaviour changes.
