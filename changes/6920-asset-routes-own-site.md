In detail:

- **A file the local server downloads on its first use is never asked for by another site (#6920):** the routes of the
  RP2040's firmware, MicroPython's build for the ESP32 node and the Spartan-6's and 7-series' nextpnr kept copies refuse a
  request another site's page made (its `Sec-Fetch-Site`), as the API does, before anything is downloaded.
