In detail:

- **The System UI tests under load (#6194):** as zynq-ps's did (#6191), the System UI tests clicked or dragged on the
  System editor's canvas (a node's head, an interface's row with the Link tool) right after the editor opened, and the
  editor's first fit, a frame later, moves its nodes: under load the click landed on the empty canvas. A shared helper,
  `systemFitted` in `test/ui/system-helpers.js`, waits until the editor's nodes have not moved across two frames; the
  System editor's, circuit's, boards', PIC24's, ESP32's, Pico's, GPIO's, SPI's, I²C's and MQTT's UI tests call it
  after opening (or reopening) the editor, zynq-ps's `openSystem` too (#6191's wait, now shared), and the editor mounted alone checks that its first fit moved the node from
  where it was drawn at mount. The app is unchanged.
