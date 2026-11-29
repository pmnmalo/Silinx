In detail:

- **The live collaboration's UI tests wait for the binding, not for 700 ms (#6284):** a drawing's editor bound to
  the shared project says so, `liveBound`, as a text editor does (#5790; web/js/collab-drawing.js), and the UI
  tests wait for it on each page (`waitBound(page)`, test/ui/collab-helpers.js): the ASM chart, circuit, state
  diagram, Petri net, schematic, truth table, wires' style, Keep a Copy, reconnection, reload, roles and live edit
  tests no longer sleep 700 ms, about two of the track's rounds, before they edit.
