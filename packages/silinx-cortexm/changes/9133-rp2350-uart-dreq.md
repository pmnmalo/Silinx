In short:

- The RP2350's DMA paced by the UARTs' DREQs too.

In detail:

- **The UARTs' DREQs (#9133):** the PL011's UARTDMACR (RXDMAE, TXDMAE, DMAONERR) is read and written; DREQ 28 and 30
  (UART0's and UART1's TX) are up while TXDMAE is set and the transmit FIFO has room, 29 and 31 (RX) while RXDMAE is set
  and the receive FIFO holds a character, held down by DMAONERR while an error interrupt is raised; a UART asks the DMA
  again at each change of its FIFOs.
