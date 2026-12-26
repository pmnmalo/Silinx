In short:

- **The circuit editor's Properties no longer lose a click or the end of a number:** a click on one of their buttons, or a
  value being typed, was cut when the drawing was drawn again meanwhile (a board's drawing loaded, a file saved).

In detail:

- **A redraw that comes by itself leaves the circuit editor's Properties under the user's hands (#11009):** the panel was
  made again at every drawing: a button pressed was gone at its release (+ SPI added nothing), and 19200 being typed as a
  baud rate was saved as 1920, nothing said. Showing the same, it is now left as it is; changed, it waits for a press to
  end, and keeps the row of the field being edited while the rest is drawn (`web/js/panel-keep.js`).
