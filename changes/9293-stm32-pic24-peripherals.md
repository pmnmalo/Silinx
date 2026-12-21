In short:

- **The STM32 and PIC24 boards' peripherals closer to the real chips:** an STM32 USART's received parity bit, its ADC's
  end of conversion when it scans several channels, a timer whose period is shortened while it counts; a PIC24 UART's
  parity error flag.

In detail:

- **The STM32's USART, ADC and timers (#9293):** as RM0008 and RM0368 give them: with parity, DR's most significant bit
  is the received parity bit; in scan mode EOC and its interrupt come at the end of the sequence (after each conversion
  with the F4's EOCS); with ARPE 0, an ARR lowered below the count lets the counter go on to its maximum and wrap
  before it overflows at ARR, and an ARR of 0 blocks it; a 32-bit timer's ARR of 0x80000000 or more is right.
- **The PIC24's UART (#9294):** PERR is that of the character at the top of the receive buffer, as FERR, and a parity
  error raises the error interrupt.
