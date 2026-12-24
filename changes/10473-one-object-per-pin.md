In short:

- **MicroPython's `Pin(5)` is the same pin each time**, on the ESP32, ESP8266, Pico 2 and Nano 33 BLE boards, as on the real
  ones: programs that compare pins or look one up in a list work, and a pin printed shows its number and mode.

In detail:

- **One object per pin (#10473):** on the boards whose MicroPython is behavioural, `Pin(5) is Pin(5)` was False and
  `print(Pin(5))` showed `<Pin object at …>`. `Pin` now gives the pin's one object, by its number, its name or itself, as
  MicroPython v1.29.0's esp32, esp8266, rp2 and nrf ports do, and prints it as each port does. The Pico 2's `Pin` takes a
  `Pin` too.
