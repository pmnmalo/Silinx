; Silinx's PIC32 oracle program (#10976): a port's levels: outputs, SET, CLR and INV, the open drain, LAT and PORT.
; Copyright 2026 Pedro Maló, MIT.
watch TRISA LATA PORTA ODCA TRISB LATB PORTB AD1PCFG TRISD LATD PORTD
put LATA, 0x55
put TRISACLR, 0xFF
get t0, PORTA
put LATASET, 0xAA
put LATACLR, 0x0F
put LATAINV, 0xFF
get t0, PORTA
get t0, LATA
put PORTA, 0x3C
get t0, LATA
put PORTAINV, 0xFF
put TRISASET, 0xF0
get t0, PORTA
put ODCASET, 1
put LATASET, 1
get t0, PORTA
put DDPCONCLR, 8
put TRISACLR, 0xF0
get t0, PORTA
put TRISBCLR, 0xF
put LATB, 0x5
get t0, PORTB
put AD1PCFG, 0xFFFF
get t0, PORTB
get t0, LATASET
put TRISD, 0xFFF0
put LATD, 0xF
get t0, PORTD
li k1, 0xBF886100
li t1, 0x3
SB t1, 0x20(k1)
done: BEQ zero, zero, done
NOP
