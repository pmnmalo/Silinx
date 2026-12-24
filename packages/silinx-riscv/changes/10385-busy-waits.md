In detail:

- **The ESP32-C3's busy waits are not run turn by turn (#10385):** a loop that only looks at the system timer, at a pin or
  at a UART's flag is passed up to the peripherals' next event, with the state its turns would leave. `Esp32c3Node`'s
  `run` leaves the core's registers behind in such a wait; its `cpu` gives them as they are.
