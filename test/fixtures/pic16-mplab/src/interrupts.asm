; Silinx's PIC16F877A oracle program (#5506): Timer0's interrupt, two flags set by the program, one
; pending that GIE lets in, SLEEP done as a NOP with it pending. Each kind counted in 0x20 to 0x22.
; Copyright 2026 Pedro Maló, MIT.
    config 0x3f3a               ; HS; the watchdog, the brown-out reset and low-voltage programming off
    watch TMR0 PIR1 PIE1
    goto main
    org 4
    movwf 0x2e
    swapf STATUS, w
    movwf 0x2f
    btfsc INTCON, 2             ; TMR0IF
    call t0
    btfsc INTCON, 1             ; INTF
    call rb0
    btfsc PIR1, 0               ; TMR1IF
    call t1
    swapf 0x2f, w
    movwf STATUS
    swapf 0x2e, f
    swapf 0x2e, w
    retfie
t0: incf 0x20, f
    bcf INTCON, 2
    return
rb0: incf 0x21, f
    bcf INTCON, 1
    return
t1: incf 0x22, f
    bcf PIR1, 0
    return
main: clrf 0x20
    clrf 0x21
    clrf 0x22
    bsf STATUS, 5
    bsf PIE1, 0                 ; TMR1IE
    movlw 0xdf                  ; Timer0 on Fosc / 4, no prescaler
    movwf OPTION_REG
    bcf STATUS, 5
    movlw 0xf8
    movwf TMR0
    movlw 0xe0                  ; GIE, PEIE, TMR0IE
    movwf INTCON
wait: btfss 0x20, 0
    goto wait
    bcf INTCON, 5
    bsf INTCON, 4               ; INTE
    bsf INTCON, 1
    nop
    nop
    bsf PIR1, 0
    nop
    nop
    bcf INTCON, 7
    bsf INTCON, 1               ; pending, GIE 0
    sleep                       ; (a NOP: section 14.14)
    nop
    movlw 0x55
    bsf INTCON, 7
    nop
    nop
    movwf 0x23
done: goto done
