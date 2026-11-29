In detail:

- **Tests of the System Emulator's ready line and of a Board project's processor node (#6290):** the ready line,
  which names the System's nodes and not a board's own USB serial terminal (#6201), is `readyText` in
  core/system-run.js, with a case on the Explorer 16/32's System (its scheduler's `pic` and `pic_usb`); and
  `processorNodeOf` (#6086) has a unit test of its own: each processor board's project, a node of kind mcu on no
  processor board, no System.
