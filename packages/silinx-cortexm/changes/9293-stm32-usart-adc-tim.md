In short:

- **The STM32's USART, ADC and timers closer to the reference manuals:** the received parity bit in DR, EOC at the end
  of a scanned sequence, a timer's ARR lowered below its count.

In detail:

- **A USART's received parity bit (#9293):** with PCE, DR's most significant bit is the parity bit received (bit 7, or
  bit 8 with M), a terminal's character's too. Before, it read 0.
- **The ADC's EOC in scan mode (#9293):** set, with its interrupt, at the end of the sequence; after each conversion only
  with the F4's EOCS. Before, it was after each conversion always.
- **A timer's ARR lowered below its count (#9293):** with ARPE 0 the counter goes on to its maximum, wraps to 0 with no
  update event and then overflows at ARR. Before, it restarted at once with an update event. A 32-bit timer's ARR, CNT
  and CCR of 0x80000000 or more are no longer taken as negative numbers, and an ARR of 0 blocks the counter.
