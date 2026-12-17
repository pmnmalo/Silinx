In detail:

- **The ESP32's MicroPython build checked again before use (#8715):** a kept download of the JSPI back end's build is
  checked against its SHA-256 on each process's first use, and downloaded again when it differs, as the firmware and the
  other downloads on first use already were (#6922).
