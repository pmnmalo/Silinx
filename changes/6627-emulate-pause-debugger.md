In short:

- **Emulate's Pause opens the debugger:** in the System Emulator, Pause stops the processor where its program is and
  shows its registers, call stack and memory or variables, with Step Into, Step Over, Step Out and Run to Cursor.

In detail:

- **Emulate's Pause into the debugger's panels (#6627, #6541's phase 4d):** the System Emulator's Pause stops its first
  processor with a source to debug before its next instruction or line, says the stop and its call stack, and shows its
  Debugger in the side panel (web/js/system-emu-debug.js; the panels in web/js/system-debug-view.js, shared with
  Simulate's view) with its steps, each run in real time until it stops; Run goes on. Its call stack is what was called
  since Pause (an Emulate run keeps no calls while it runs at full speed). The MCP's simulate with controls takes pause
  and debug. Portuguese; docs. Tests: UI processor-debugger's Emulate, system-debug's MCP.
