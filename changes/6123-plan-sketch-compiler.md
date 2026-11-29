In short:

- **The System's build plan names the sketch's real compiler:** Build Plan, the Implement tree's tips and check_system say
  an Arduino's sketch is compiled by Silinx's avr-gcc, or by arduino-cli when config.json names it, as the build does.

In detail:

- **A System's build plan: the compiler of an Arduino's sketch the one that builds it (#6123):** core/system-plan.js
  systemBuildPlan takes `sketch` ('avr-gcc', the default and the browser's, or 'arduino-cli'), its entry's `build` and
  its line ("compiled by Silinx's avr-gcc") from it; the server's plan (server/system-plan.js planOf) gives it
  server/avr-compile.js sketchCompiler's kind, the function Build All compiles with. Unit, server, MCP (check_system's
  plan) and UI tests of both compilers.
