In short:

- **Tabs of files with the same name** say which device's they are: `gate.v (aa)` and `gate.v (bb)`.
- **The bench's warnings name a board** as the Design pane does, not by its part's id.

In detail:

- **Two open documents with one title say whose they are in their tabs (#11303):** their device, `bench` or `lib`, or their
  folder when both are of one device; the views made from a drawing too. A title no other open document has stays alone.
- **The bench's live warnings and Check Circuit's name a device by its name (#11303):** "second (Digilent Basys2) joins
  nothing", no longer "F2 (Digilent Basys2)…": the shorts', a boot pin's and another board's constraints' too, in the
  interface and by the MCP.
