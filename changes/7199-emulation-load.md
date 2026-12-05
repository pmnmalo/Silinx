In short:
- Emulate Bench shows its load ("6 devices: emulation at 0.3× real time") and slows down instead of refusing; a run that stays below half its rate is said once in the console, the browser edition's line suggesting Silinx on your computer.

In detail:
- **The emulation's load (#7199, #7189's phase 11):** one worker and one scheduler for every device, as before (the maintainer's choice); Emulate Bench's status line says its devices and its rate against real time, and a run below half its chosen rate for 5 s (the maintainer's threshold) is said once in the console, slowed down to keep up, the browser edition's line suggesting Silinx on your computer (`core/emulation-load.js`: loadText, slowWatch, slowWarning; web/js/system-emu-view.js). Portuguese. Tests: emulation-load, UI emulation-load.
