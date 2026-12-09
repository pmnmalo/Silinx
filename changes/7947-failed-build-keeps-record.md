In short:

- **A firmware that failed to build is not run stale:** after a build that failed, the next Try it, Emulate or Simulate
  Bench builds the microcontroller's program again and says why it fails, instead of running the old firmware.

In detail:

- **A failed build keeps the record of the last good one (#7947):** a microcontroller's build (a PIC24's by XC16, an
  Arduino's by arduino-cli, an STM32's by arm-none-eabi-gcc) emptied its build folder first, the record of its last build
  (`built-from.json`) with it. When it failed, the node's earlier `.hex` was left with no record, read as one written by
  hand, so the next run started it as it was, with no build and no word. The folder is now emptied but for that record
  (`server/system-plan.js` `emptyBuildFolder`), so the `.hex` is out of date while a source differs from its build, and
  is built again before the next run.
