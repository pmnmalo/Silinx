In short:

- Circuits: a part package may have a text display on its body, its text chosen by its pins' levels ("CLOSED",
  "OPEN"), shown in Try it and by the MCP's simulate_drawing.

In detail:

- **A part package's text display (#6503, #6394):** a bit `text` (`core/part-check-bits.js`): one to three pins and a
  text of at most 16 characters on one line for each combination of their levels, the first pin first. Its text
  (`core/part-text.js` bitText: none for a combination it has not, `?` while a pin is unknown or floating) is drawn on
  the body as text (`web/js/circuit-draw-bits.js`: its first text dim while not trying it), and `simulate_drawing` says
  each one's (`core/part-bits.js` shownTexts: a step's line, its data's `texts`). The serial text display is #6504.
  Docs: circuits; SECURITY.md. Tests: part-bits, mcp-parts, UI circuit-part-packages.
