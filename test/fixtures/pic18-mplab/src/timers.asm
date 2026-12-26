; Silinx's PIC18F452 oracle program (#10878): Timer0 in 8 and in 16 bits, its high byte's latch, its prescaler; Timer1 and
; Timer3 read as 16 bits; Timer2's period and postscaler. The low bytes are read by the program, never by the trace.
; Copyright 2026 Pedro Maló, MIT.
    watch T0CON T1CON T2CON T3CON PIR1 PIR2
    movlw 0xfa
    movwf TMR0L
    movlw 0xc8                  ; on, 8 bits, no prescaler
    movwf T0CON
l1: btfss INTCON, 2
    bra l1
    movff TMR0L, 0x00
    bcf INTCON, 2
    clrf T0CON
    movlw 0xff
    movwf TMR0H                 ; (its latch)
    movlw 0xf8
    movff WREG, TMR0L
    movlw 0x80                  ; on, 16 bits, 1:2
    movwf T0CON
l2: btfss INTCON, 2
    bra l2
    movff TMR0L, 0x01
    movff TMR0H, 0x02
    clrf T0CON
    movlw 0xff
    movwf TMR1H
    movlw 0xf0
    movff WREG, TMR1L
    movlw 0x81                  ; on, 16 bits at once
    movwf T1CON
l3: btfss PIR1, 0
    bra l3
    movff TMR1L, 0x03
    movff TMR1H, 0x04
    clrf T1CON
    movlw 0xff
    movwf TMR3H
    movlw 0xf0
    movff WREG, TMR3L
    movlw 0x91                  ; 1:2
    movwf T3CON
l4: btfss PIR2, 1
    bra l4
    movff TMR3L, 0x05
    clrf T3CON
    movlw 4
    movwf PR2
    movlw 0x0c                  ; on, 1:1, every second match
    movwf T2CON
l5: btfss PIR1, 1
    bra l5
    movff TMR2, 0x06
    clrf T2CON
done: bra done
