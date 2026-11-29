In short:

- The Multi-function Shield: a part of the circuit placed on an Arduino Uno, with its four LEDs, three buttons,
  four-digit display and buzzer, which the Uno's program drives in the System Emulator, as the real shield on the bench.

In detail:

- **Shields as parts: the Multi-function Shield (#6321, part of the assembly model's phase 2, #6313):** a shield
  (`core/circuit-shields.js`, a part of kind `shield`, the Parts panel's Shields) has the pins of the board's header it
  uses, where the board's part has them, so that placed on an Arduino Uno its pins are the Uno's and the circuit's nets
  join them with no wire. Dropped or moved within 3 steps of an Uno, it goes onto it; moving the Uno moves it; Check
  takes its pins on the Uno's as its header, and warns of a shield on no board. The Multi-function Shield as the real
  one wires it: LEDs D1–D4 on D13…D10 (lit at 0), buttons S1–S3 on A1…A3 (pulled up), the buzzer on D3 (at 0), and the
  display on two 74HC595s (data D8, clock D7, latch D4; the segments, active low, then the digits' select), its digits
  seen with the eye's persistence (25 ms), said as text in a run (`SH1 shows |12.34|`: the System's run, the MCP's
  `simulate`), its potentiometer on A0 drawn. Drawn as the board (`web/js/circuit-draw-shield.js`), in the Circuit
  editor and the System Emulator, its buttons held while the pointer is down; its Part info, in Portuguese too. Tests:
  circuit-shields (its pins against the Uno's, the display against the shield's libraries' bytes, the persistence, the
  LEDs, the buttons, the buzzer, unpowered, the snap and the carry), mcp-shield, mcp-circuit (the library's list), the
  UI test circuit-shield (both interfaces, Portuguese).
