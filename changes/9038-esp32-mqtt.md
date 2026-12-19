In short:

- An ESP32 (the DevKitC, the ESP32-C3, the ESP32-S3) has Wi-Fi on the bench as the Pico W has: its **+ MQTT** interface,
  cabled to the MQTT broker, and its MicroPython program's `network` and `umqtt.simple`.

In detail:

- **The ESP32's network (#9038):** the ESP32 boards have a network (`core/bench-doc.js`), so each placed on the bench gets
  its MQTT interface and the check takes its MQTT cable to the broker; its behavioural MicroPython gets the Pico W's
  `network` and `umqtt.simple` (`core/micropython-net.js`) and its console's `sys.stdin` polled (the Pico 2's, now shared,
  `core/esp32-python.js`), its frames taken off its console onto its cable and the broker's typed back to it
  (`core/bench-sim-esp32.js`), on both back ends. The refusals name the ESP32 too ("a Pico W's, a Pico 2 W's or an
  ESP32's"). The MCP's `edit_circuit`, `check_drawing` and `simulate` do the same.
