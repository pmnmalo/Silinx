In detail:

- **The ESP32-C3's UARTs tell their state (#9232):** `UART_FSM_STATUS` is not 0 while a frame is sent or received, so that a
  program can wait for its last byte's end; and an update of their settings (`UART_REG_UPDATE`) asked for before
  `UART_UPDATE_CTRL` is cleared, which the manual does not allow, is said in the run's messages.
