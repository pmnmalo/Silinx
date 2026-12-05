In short:
- Building a microcontroller's firmware says which of its drawings its program does not call (they are not built into it).

In detail:
- **A microcontroller's drawing its program does not call (part of #7197, #7189's phase 9):** a drawing's C in a microcontroller's folder whose `<module>_init()` and `<module>_tick()` the node's program (its other C, C++ and sketch files) calls neither of is said by the firmware's build, the Arduino's and the PIC24's on the server and the Arduino's in the browser: *lock (uno/lock.c): not built: uno's program calls neither lock_init() nor lock_tick()* (`core/node-units.js`: a drawing's unit known by its first line, a call in a comment none). Portuguese. Tests: node-units, avr-compile-server.
