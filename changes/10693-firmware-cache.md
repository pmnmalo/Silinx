In detail:

- CI keeps the pinned firmwares its tests download (the Pico's, the micro:bit's, the UVM library's) from one run to the next,
  each checked against its SHA-256 when it is taken: a server that does not answer (HTTP 503) no longer fails a pull request
  that changes nothing of them (#10693).
- The micro:bit's firmware and the ESP32's MicroPython build, on the local server, are asked for three times when their server
  refuses for a while (HTTP 429 or 5xx), as the Pico's were (#10693).
