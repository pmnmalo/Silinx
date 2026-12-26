; Silinx's PIC32 oracle program (#10976): the change notification of an input the program drives.
; Copyright 2026 Pedro Maló, MIT.
watch CNCON CNEN PORTD IFS1
put TRISDCLR, 0x10
put CNENSET, 0x2000
put CNCONSET, 0x8000
get t0, PORTD
put LATDSET, 0x10
NOP
NOP
NOP
get t0, PORTD
put IFS1CLR, 1
put LATDCLR, 0x10
NOP
NOP
NOP
done: BEQ zero, zero, done
NOP
