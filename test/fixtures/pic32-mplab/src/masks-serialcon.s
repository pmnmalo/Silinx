; Silinx's PIC32 oracle program (#10976): the bits a program writes: the UARTs' and SPI modules' control, off.
; Copyright 2026 Pedro Maló, MIT.
watch U1MODE U1STA U2MODE U2STA SPI1CON SPI1STAT SPI2CON SPI2STAT
put U1MODE, 0xFFFF7FFF
get t0, U1MODE
put U1MODE, 0
put U1STA, 0xFFFFEBFF
get t0, U1STA
put U1STA, 0
put U2MODE, 0xFFFF7FFF
get t0, U2MODE
put U2MODE, 0
put U2STA, 0xFFFFEBFF
get t0, U2STA
put U2STA, 0
put SPI1CON, 0xFFFF7FFF
get t0, SPI1CON
put SPI1CON, 0
put SPI2CON, 0xFFFF7FFF
get t0, SPI2CON
put SPI2CON, 0
put SPI1STAT, 0xFFFFFFFF
get t0, SPI1STAT
put SPI1STAT, 0
done: BEQ zero, zero, done
NOP
