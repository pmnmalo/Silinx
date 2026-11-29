In short:

- A System's bench has a Terminal and an MQTT broker among its parts (the Parts panel's Instruments).

In detail:

- **A System's instruments as bench parts (#6433, the bench-only design #6431):** the Circuit editor's Parts panel has an
  Instruments group: the Terminal, drawn as a computer's screen with its USB-serial cable's end (its TX and RX, where a
  cable's wires land), and the MQTT broker, a server's case (a network: no cable, no pins). Each placed on a System's bench
  is a node of its kind (`term`, `broker`), said in the console as a board's; the Cable tool joins a board's UART to the
  Terminal's. `edit_circuit` places them and cables the Terminal; the Part info says what each does (Portuguese too).
