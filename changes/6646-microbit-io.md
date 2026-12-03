In short:

- The micro:bit's input and output: `uart` (USB or its pins), `i2c` and `spi`, `music` with its built-in tunes on pin0 and its
  speaker, its microphone, and `radio` between the micro:bits of a System. Emulate and the MCP show the sound level, the
  speaker's tone and the radio.

In detail:

- **The micro:bit's input and output (#6646, phase 3):** core/microbit-python-io.js, after `microbit`, drives the ESP32's
  UART, SoftI2C and SoftSPI on the edge connector's P pins. core/esp32-buses.js and core/system-sim-esp32.js now name a
  bus's and a UART's pins by the node's prefix.
  - **`uart`**: USB (the console) by default, or its pins.
  - **`i2c`** (P19, P20) and **`spi`** (P13, P15, P14): with the micro:bit port's defaults and errors.
  - **`music`**: modmusic.c's note periods, tempo and articulation, and its 21 built-in tunes, on pin0 as a 12.5 % PWM
    and on the speaker (its tone kept by the node). `wait=False` by a timer. Also `speaker` and `set_volume`.
  - **The microphone**: its level the board's new sensor `SOUND`; its events LOUD and QUIET at Silinx's thresholds.
  - **`radio`**: core/microbit-radio.js's air, shared by a run's micro:bits (the context's). Each packet arrives after
    its airtime, a sender's in order; received by those on its channel, group, address and rate, at most the queue's
    worth. Its config, its errors and its packets' string header are modradio.c's.
  - **`audio`** and **`Sound`** are named, `audio.play` refused.
  - The engine's micro:bit state is now one class (core/microbit-sense.js MicrobitInputs: sensors, gestures, sound
    events, radio queue).
- **The board:** its System interfaces are `UART` (P1, P2), `SPI` and `I2C`. A UART's RX that no link drives floats on a
  board marked `rxFloats` (the micro:bit's P2: nothing on it drives P2), instead of idling at 1 (core/system-build.js).
- **Emulate:** the sound level's slider, the speaker's tone and the radio's state under the board. **The MCP:** simulate's
  `SOUND` control, and the speaker and radio on the board's line. Docs: docs/SYSTEMS.md. Portuguese.
- Tests: system-sim-nrf52-io (new: music's frequencies and times, the tunes, pitch, stop, `wait=False`, the speaker
  off; uart over USB and to a terminal; i2c and spi; the microphone; radio between four micro:bits), system-sim-nrf52,
  mcp-microbit, the UI test microbit (the sound level, the speaker, the radio, Portuguese).
