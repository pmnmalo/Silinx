In short:

- **Boards in MicroPython, and a Zynq's processing system:** on a loaded computer, a run no longer loses some of the
  program's pin changes (an LCD that stayed off), nor stands still for up to 30 s.

In detail:

- **A Worker's late wake-up taken for a new command (#9525):** the scheduler's wake-up of a command, coming after the
  Worker had answered it, made the Worker take the same command again and write an empty answer over the one not read
  yet: the pin changes of that window were lost. `core/esp32-link.js` now waits until the command's number changes.
- **An answer missed until the time limit (#9525):** an answer that came between the scheduler's two looks at its number
  was waited for up to 30 s, the simulation still meanwhile, then read. It looks once a turn now.
