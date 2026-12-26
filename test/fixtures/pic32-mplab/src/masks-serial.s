; Silinx's PIC32 oracle program (#10976): the bits a program writes: the UARTs and the SPI modules, off.
; Copyright 2026 Pedro Maló, MIT.
watch U1BRG U2BRG SPI1BRG SPI2BRG
put U1BRG, 0xFFFFFFFF
get t0, U1BRG
put U1BRG, 0x0
get t0, U1BRG
put U2BRG, 0xFFFFFFFF
get t0, U2BRG
put U2BRG, 0x0
get t0, U2BRG
put SPI1BRG, 0xFFFFFFFF
get t0, SPI1BRG
put SPI1BRG, 0x0
get t0, SPI1BRG
put SPI2BRG, 0xFFFFFFFF
get t0, SPI2BRG
put SPI2BRG, 0x0
get t0, SPI2BRG
done: BEQ zero, zero, done
NOP
