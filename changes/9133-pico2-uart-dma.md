In detail:

- **A Pico 2's UARTs by DMA (#9133):** silinx-cortexm's RP2350 DMA is paced by the UARTs' DREQs too (UARTDMACR's TX
  and RX requests, DMAONERR), so a program that sends or receives a UART's characters by DMA runs on the bench.
