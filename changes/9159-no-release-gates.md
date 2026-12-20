In short:

- **A release has every feature:** the processor boards (Arduino, ESP32, Raspberry Pi Pico and Pico 2, STM32, PIC24,
  MSP430, micro:bit), New Project's Multi-device start and benches of several devices, with Build All and Program All,
  are no longer kept to the development build: a release offers everything the development build does.

In detail:

- **No release channel, no development-only gate (#9159):** core/build-channel.js, server/build-channel.js and the page's
  `/build-channel.js` removed with `SYSTEMS_IN_RELEASE`, `systemsOn()`, `SYSTEMS_OFF` and `SILINX_CHANNEL`; every check
  that held a feature back in a release removed (New Project's Multi-device card and Device Types, the bench examples,
  the processor boards' projects, a second device and the instruments on the bench, the bench's Check, Simulate and Try
  it, the Register Map source, the Design pane's Bench row, About's sentence on the Systems; the MCP's `new_project`,
  `new_project_from_example`, `list_examples`, `edit_circuit`, `check_drawing`, `simulate` and `try_it`); the Teaching
  tab's switch, hidden in every build alike, moved to core/teaching-tab.js. The gate's tests removed, test/release-features.test.js
  and New Project's UI test checking that a release offers what the development build does; the docs' development-build
  notes removed and the specification's "In a release" rewritten: a release carries every feature.
