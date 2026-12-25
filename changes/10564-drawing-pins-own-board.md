In short:

- **A drawing's program uses its own board's pins:** on the ESP32-C3 and S3 boards, the D1 mini and the NodeMCU, whose
  MicroPython took the ESP32 DevKit's, and on a Mega 2560 and a Leonardo, whose C took `A0` as the Uno's.

In detail:

- **A drawing's MicroPython on its board's own GPIOs (#10564):** every ESP32 board but the DevKitC had the DevKitC's free pins,
  some of which it does not have; the XIAO ESP32C3 and ESP32S3, the Nano ESP32, the D1 mini and the NodeMCU were also said
  not to run MicroPython. Each now has its own, without its strapping pins, its USB's and its serial port's. A design that
  needs more pins than its board has free is refused, saying how many there are. For a micro:bit and a Nano 33 BLE, whose
  program was the DevKitC's, it is said not to be made yet.
- **A drawing's C on a Mega 2560 and a Leonardo (#10564):** a port on `A0` was written as pin 14, the Uno's number; it is 54
  and 18. The Mega's D14 to D53 and A6 to A15 can be given to a port, and `D0` on a Leonardo is not warned as its USB's.
