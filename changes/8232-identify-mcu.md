In short:

- **Identify, the microcontroller boards:** with several Arduino Unos or Nanos connected, Signal resets one (its L LED
  flashes, its sketch starts again); with several Nucleo-F401RE or Blue Pill boards, its LED blinks its number. Neither
  writes the board's flash. An MSP430 LaunchPad's is refused, said (its programmer cannot pick one by its serial number).
- **No serial number in a shared copy:** Export Project, a design's link and Share Project leave out the boards' serial
  numbers, which belong to the computer they were stored on.

In detail:

- **Identify, the microcontrollers' signs (#8232):** `core/identify-mcu.js` (how each board signals, what it shows, an
  STM32's OpenOCD script: its LED's registers written, its program reset and run again) and `server/board-identify-mcu.js`
  (an Arduino's DTR reset on its serial port; OpenOCD run on the ST-Link's serial number); the candidates' `how`, the
  dialog's note for each kind; the MSP430 LaunchPads refused, said; the MCP's `program_board` `identify` on them.
- **The boards' serial numbers left out of exported and shared copies (#8232):** `core/usb-id.js` `withoutSerials` in
  Export Project's zip (the local server's and the browser edition's), a design's link (`core/design-link.js`) and a live
  share (`core/collab-doc.js` `publishProject`, `putFile`).
