In short:

- **The debugger's steps:** a processor stopped in Simulate (at a breakpoint, or by Pause) has Step Into, Step Over, Step
  Out and Run to Cursor, and shows its call stack and its memory, for an Arduino's and a PIC24's assembly programs.

In detail:

- **The debugger's steps, call stack and memory (#6609, #6541's phase 4a):** core/system-debug.js, the adapters' debugger
  (AVR, PIC24) after #6565's breakpoints: Step Into, Step Over, Step Out (by the call stack: a call an instruction whose
  stack grew by a return address, its next instruction's; a return the stack back where it was), Run to Cursor (the
  editor's cursor's line, a breakpoint used once), Pause (stopped before the next instruction); a breakpoint on the way
  stops any of them. The Simulate view's buttons (Step Into replaces Step), its Call stack and Memory panels (the rows of
  its data labels and its stack's top), each stop's call stack in the console; the report's `debug`. The MCP's simulate's
  `pause` and `debug` (its steps after each stop, each stop with its call stack; `stops`, `stopped`'s stack and memory).
  Portuguese; docs. Tests: system-debug (the steps on an AVR and a PIC24, Run to Cursor, Pause, the call stack, the
  memory, the waves unchanged, the MCP), UI processor-debugger; processor-sim-break and system-breaks follow.
