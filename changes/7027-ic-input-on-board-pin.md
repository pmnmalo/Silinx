In short:

- **No "floating" warning for a chip on a board's pins:** a 74HC595 (or any IC) whose inputs are wired to a board's
  pins, as on the Arduino's and the ESP32-C3's shields, is no longer warned floating when its bench is opened.

In detail:

- **An IC's input on a board's pin is driven (#7027):** the Circuit editor's check (core/circuit-check.js `checkIc`)
  warned such an input floating when the circuit was checked alone (a board's pin is not one of its drivers), while the
  System's check, where the board's node drives it, did not. It now takes a board's pin as driving it, as the servo's,
  the SD card's, the stepper's and the HC-SR04's checks did already.
