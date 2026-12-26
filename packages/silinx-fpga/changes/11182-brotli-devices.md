In detail:

- **A device description in Brotli (#11182):** the Node side (`findDeviceGraph`, `shippedDevicePath`, `loadDeviceCache`) finds and loads
  `<part>.json.br` as it does `<part>.json.gz`: Silinx's release zip holds them so. The package itself ships gzip, as before.
