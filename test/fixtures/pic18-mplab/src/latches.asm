; Silinx's PIC18F452 oracle program (#10948): the 16-bit timers, stopped, loaded through their high bytes' buffers by MOVWF,
; CLRF, SETF and MOVFF, and by two instructions that read the low byte first, then read back.
; Copyright 2026 Pedro Maló, MIT.
    watch T0CON T1CON T3CON TMR0H TMR1H TMR3H
    movlw 0x08                  ; off, 16 bits
    movwf T0CON
    movlw 0x80                  ; off, 16 bits at once
    movwf T1CON
    movwf T3CON
; Timer0
    movlw 0x11
    movwf TMR0H
    movlw 0xa2
    movwf TMR0L
    movff TMR0L, 0x00
    movff TMR0H, 0x01
    movlw 0x12
    movwf TMR0H
    movlw 0xa3
    clrf TMR0L
    movff TMR0L, 0x00
    movff TMR0H, 0x01
    movlw 0x13
    movwf TMR0H
    movlw 0xa4
    setf TMR0L
    movff TMR0L, 0x00
    movff TMR0H, 0x01
    movlw 0x14
    movwf TMR0H
    movlw 0xa5
    movff WREG, TMR0L
    movff TMR0L, 0x00
    movff TMR0H, 0x01
    movlw 0x15
    movwf TMR0H
    movlw 0xa6
    bsf TMR0L, 0
    movff TMR0L, 0x00
    movff TMR0H, 0x01
    movlw 0x16
    movwf TMR0H
    movlw 0xa7
    negf TMR0L
    movff TMR0L, 0x00
    movff TMR0H, 0x01
; Timer1
    movlw 0x21
    movwf TMR1H
    movlw 0xa2
    movwf TMR1L
    movff TMR1L, 0x00
    movff TMR1H, 0x01
    movlw 0x22
    movwf TMR1H
    movlw 0xa3
    clrf TMR1L
    movff TMR1L, 0x00
    movff TMR1H, 0x01
    movlw 0x23
    movwf TMR1H
    movlw 0xa4
    setf TMR1L
    movff TMR1L, 0x00
    movff TMR1H, 0x01
    movlw 0x24
    movwf TMR1H
    movlw 0xa5
    movff WREG, TMR1L
    movff TMR1L, 0x00
    movff TMR1H, 0x01
    movlw 0x25
    movwf TMR1H
    movlw 0xa6
    bsf TMR1L, 0
    movff TMR1L, 0x00
    movff TMR1H, 0x01
    movlw 0x26
    movwf TMR1H
    movlw 0xa7
    negf TMR1L
    movff TMR1L, 0x00
    movff TMR1H, 0x01
; Timer3
    movlw 0x41
    movwf TMR3H
    movlw 0xa2
    movwf TMR3L
    movff TMR3L, 0x00
    movff TMR3H, 0x01
    movlw 0x42
    movwf TMR3H
    movlw 0xa3
    clrf TMR3L
    movff TMR3L, 0x00
    movff TMR3H, 0x01
    movlw 0x43
    movwf TMR3H
    movlw 0xa4
    setf TMR3L
    movff TMR3L, 0x00
    movff TMR3H, 0x01
    movlw 0x44
    movwf TMR3H
    movlw 0xa5
    movff WREG, TMR3L
    movff TMR3L, 0x00
    movff TMR3H, 0x01
    movlw 0x45
    movwf TMR3H
    movlw 0xa6
    bsf TMR3L, 0
    movff TMR3L, 0x00
    movff TMR3H, 0x01
    movlw 0x46
    movwf TMR3H
    movlw 0xa7
    negf TMR3L
    movff TMR3L, 0x00
    movff TMR3H, 0x01
done: bra done
