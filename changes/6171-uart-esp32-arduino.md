In short:

- The uart example on the ESP32 and the Arduino Uno: uart-esp32 and uart-arduino, on their shields, the terminal their
  console and their USB serial port (#6171).
- An Arduino or an Explorer 16/32 with its shield keeps its USB serial port's terminal (#6172).

In detail:

- **uart-esp32 and uart-arduino (#6171):** the uart example's behaviour (an echo, the characters counted on the LCD, the
  last one on LD0..LD7, BTN0 sending a message), each with its stimulus file in its Simulation Properties. The ESP32's
  in MicroPython: its console read a line at a time by input(), a Timer watching BTN0 meanwhile; uart-esp32 is the
  ESP32's Board example now, no longer the old name of uart-fpga-esp32. The Arduino's an Arduino sketch on its Serial
  (`uno.usb`, #5885). Tested by `test/processor-examples-esp32.test.js` and `test/processor-examples-arduino.test.js`.
- **A processor board's USB serial terminal with its shield (#6172):** `core/system-usb-serial.js` gave the terminal only
  to a System of one node, so a Board project with its shield had none; the shield no longer counts, its wires still
  turning the port off when they take its pins. Regression test in `test/system-usb-serial.test.js`.
