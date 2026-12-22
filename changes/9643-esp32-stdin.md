In short:

- **`sys.stdin` on every ESP32:** a MicroPython program that reads `sys.stdin` no longer stops with `OSError: 29` when its
  board has no MQTT interface.

In detail:

- **The ESP32's `sys.stdin` whatever its interfaces (#9643):** the console's `sys.stdin` and `select.poll` were given only to
  an ESP32 with a network (#9038). Every ESP32 board has them now, the DevKitC, the C3 and the S3; `input()` is unchanged.
