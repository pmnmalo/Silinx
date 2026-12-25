In detail:

- **An Arduino Uno R4's circuit sleeps while it has nothing to do (#10749):** the R4's engine tells when a pin of its begins
  or ceases to be only pulled, as the STM32's does (#10395); now tested, by its header's pins' names, with its UART's TX too.
