In short:

- BREAK (a software breakpoint, XC16's `__builtin_software_breakpoint`, its default trap handler's) is said as BREAK
  with no debugger attached, not as an illegal instruction; the device resets as before.

In detail:

- **BREAK with no debugger attached (#6041):** 0xDA4000 was decoded as an illegal instruction, and the console said
  "illegal instruction 0xDA4000". A device with no debugger attached resets on it (XC16's manual; the Programmer's
  Reference Manual, DS70000157, has no entry for it): the same reset, 1 cycle, the PC 0, RCON's IOPUWR, now said as
  `BREAK with no debugger attached: the device resets`. The top byte's other words stay illegal instructions. A test
  runs the instruction word.
