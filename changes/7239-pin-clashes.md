In short:
- A microcontroller's pin that two drawings take, one of them writing it, is said again: when a drawing's code is made and when the firmware is built.

In detail:
- **A pin two drawings take (Fixes #7239):** the warning the sketch generated from a microcontroller's drawings said until #7197 retired it (*uno: D5 D6 D7 are timer's secs and waits's phase: give one of them its pins (a GPIO interface of the node named as its port)*, one for the pins of the same two ports, none for a pin both only read) is said again, in a C or C++ node: when a drawing's code is made (core/drawing-sync.js: the editors' and the MCP's write_file) and when the firmware is built (the Arduino's and the PIC24's on the server, the Arduino's in the browser), from the drawings' C in the node's folder (`core/node-units.js` pinClashes, unitsOf; the tests' sketch helper uses it). Tests: node-units, mcp-cpu-drawing, avr-compile-server.
