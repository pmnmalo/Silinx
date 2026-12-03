In detail:

- **An STM32 part as a System's node (#6647, phase 3):** `Stm32Node` (`src/stm32-node.js`) gives the node contract's
  `run(t1, inputEvents)`. Its time is in ps, and each input event is applied at its time; the changes of the pins it
  drives come back in time order. BKPT with no debugger is a HardFault, and a lockup stops the core while its time goes
  on. Its messages carry their times. `PART_PINS` lists each part's pins as its package has them; the core's log entries
  carry their time when a part keeps one (`cpu.clock`).
