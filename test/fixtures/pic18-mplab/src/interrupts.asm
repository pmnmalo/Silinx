; Silinx's PIC18F452 oracle program (#10878): the interrupts: one priority as the mid-range's, then two (IPEN), a high one
; in a low one's handler, RETFIE with the fast register stack; flags the program sets.
; Copyright 2026 Pedro Maló, MIT.
    watch PIR1 PIE1 IPR1 RCON INTCON3 TOSL
    goto main
    org 0x08
    incf 0x00, f
    bcf INTCON, 1               ; INT0IF
    bcf PIR1, 0                 ; TMR1IF
    retfie 1
    org 0x18
    movwf 0x0e
    movff STATUS, 0x0d
    incf 0x01, f
    bcf PIR1, 1                 ; TMR2IF
    bsf INTCON, 1               ; the high one in it
    nop
    nop
    movff 0x00, 0x02
    movff 0x0d, STATUS
    movf 0x0e, w
    retfie
main: clrf 0x00
    clrf 0x01
    movlw 0x5a
    bsf INTCON, 4               ; INT0IE
    bsf PIE1, 0
    bsf INTCON, 1
    nop
    bsf INTCON, 7               ; GIE lets it in
    nop
    nop
    nop
    bsf PIR1, 0                 ; a peripheral's, PEIE 0
    nop
    nop
    bsf INTCON, 6
    nop
    nop
    nop
    bsf RCON, 7                 ; IPEN
    bcf IPR1, 1                 ; Timer2's the low one
    bsf PIE1, 1
    bsf PIR1, 1
    nop
    nop
    nop
    bcf INTCON, 7
    bsf INTCON, 1
    bsf PIR1, 1                 ; both held
    nop
    nop
    bsf INTCON, 7
    nop
    nop
    nop
    nop
    movwf 0x03                  ; 0x5A
done: bra done
