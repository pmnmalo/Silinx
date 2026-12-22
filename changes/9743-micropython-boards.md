In short:

- **asyncio on the simulated ESP32:** programs with tasks (`asyncio.run`, `gather`, `Event`, `Lock`) run, in the
  simulation's time.

In detail:

- **asyncio on a behavioural ESP32 and Pico 2 (#9743):** `asyncio.run(main())` stopped with "module 'asyncio' has no
  attribute 'run'"; MicroPython's own asyncio runs now on the node's virtual time, its streams aside. The micro:bit's
  firmware has none: `import asyncio` there is an ImportError, as on the board.
- **The micro:bit's `scale()` (#9744):** an integer when both numbers of `to` are integers, as on the board; it was always
  a float, which `display.set_pixel` and a list's index refused.
- **What a simulated MicroPython board lacks says so (#9745):** a documented call that is not simulated (`machine.RTC`,
  `UART.flush`, `run_every`…) stops the program with its name, a module of the board's firmware (`onewire`, `neopixel`…)
  with a line that says the node does not have it; the guide lists them. `Pin.toggle` and `UART.readinto` work on the ESP32.
- **The ESP32's input-only pins (#9746):** `Pin(34, Pin.OUT)` is `ValueError: pin can only be input` on GPIO34 to GPIO39,
  as MicroPython says.
