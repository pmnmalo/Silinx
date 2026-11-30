In short:

- Circuits: a part package may have a serial display, the characters it receives on a pin over a UART shown on its body.

In detail:

- **A part package's serial display (#6504, #6394):** a bit `serial` (`core/part-check-bits.js`: an input pin, a baud
  rate of the System's, 1200 to 115200, one or two lines of 8 to 20 characters) whose pin the circuit simulator reads as
  a UART's, 8N1, with the Board Emulator's receiver (`core/circuit-uart.js` on `core/uart.js`'s UartDecoder, sampled at
  its own wake-ups: `core/circuit-sim-devices.js`), shown as a small terminal (a full line goes on to the next, a line
  feed scrolls, a carriage return, a backspace, a form feed), as text only, on its body in Try it and the Board
  Emulator (`web/js/circuit-draw-bits.js`), in `simulate_drawing`'s lines and data (`serials`) and in a System's run;
  added and set in the Part editor (its pin, baud rate, lines, columns). A drawn part's pin a bit reads is an input,
  not driven (a serial display's pin wired to a switch's no short). Docs: circuits; SECURITY.md. Tests: part-serial
  (every baud rate, a sender 3 % off, the terminal's control characters, a framing error and a glitch; in a circuit and
  its HDL in VHDL and Verilog with no warnings), part-edit-bits, mcp-parts, UI circuit-part-packages (a frame in Try it
  shown as text) and part-editor (its fields in Portuguese).
