In short:

- **Build All and Build Plan in Portuguese:** the plan, each device's build and the count are said in the
  interface's language.

In detail:

- **Build All's and Build Plan's lines in Portuguese (#9265):** the plan's every state, reason, toolchain and
  programmer, Build All's own lines, each device's program, firmware and memory, and `Process failed: …`
  (`web/js/i18n-build.js`, loaded after start-up). The console
  tells Build's own lines from the toolchains' output (`core/bench-plan.js` `ownBuildLines`), draws them in the
  interface's language and again when it changes; the compilers' own messages stay as they wrote them. A
  micro:bit's plan line says how its `.hex` is made, not `undefined`.
