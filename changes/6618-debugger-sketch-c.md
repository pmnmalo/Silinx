In short:

- **Debug an Arduino sketch's C:** after its Build, breakpoints on the lines of a sketch's .ino, .c or .cpp, and the
  debugger's steps, call stack and memory by its C lines in Simulate.

In detail:

- **The debugger for an Arduino sketch's C (#6618, #6541's phase 4b):** Silinx's avr-gcc compiles with -g (the Arduino
  AVR core's recipes', its .hex the same); Build keeps the ELF in build/nodes/<id>/firmware.elf.b64 (arduino-cli's too);
  a Simulate run reads its DWARF line table and its symbols (core/elf-dwarf.js, core/c-debug.js) when it is the node's
  firmware: breakpoints on a sketch's lines (the editor's gutter on .ino, .c, .cpp), the steps by its C lines, the call
  stack by its functions (the core's by name, with no line), its globals in the memory and the waves. The debugger's
  lines in several files (core/system-breaks.js debugLines). The MCP's simulate steps through them. Docs. Tests: c-debug
  (the ELF with -g, its lines, symbols, a mismatched ELF refused; the MCP's Build and steps), UI processor-debugger's
  sketch.
