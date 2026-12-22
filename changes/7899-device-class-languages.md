In detail:

- **The devices' languages in the classes' registry (#7899, its second part):** the base languages of each device class,
  and those each microcontroller's architecture takes, are in `core/device-classes.js`; the node kinds' list, the
  processor boards' `langs`, the build plan, the debugger's C and MicroPython lines and the default languages read them
  there, instead of lists of architectures written out in each. No change in what Silinx does.
