; Silinx's PIC16F877A oracle program (#5506): the jumps: the skips taken and not, CALL, RETURN, a RETLW table
; by PCL, a routine in the second page by PCLATH.
; Copyright 2026 Pedro Maló, MIT.
    config 0x3f3a               ; HS; the watchdog, the brown-out reset and low-voltage programming off
    clrf 0x20
    movlw 3
    movwf 0x21
loop: incf 0x20, f
    decfsz 0x21, f
    goto loop
    movlw 0xfe
    movwf 0x22
up: incfsz 0x22, f
    goto up
    btfsc 0x20, 2               ; skips
    clrf 0x20
    btfss 0x20, 0               ; skips
    clrf 0x20
    btfss 0x20, 2               ; does not
    bsf 0x20, 7
    btfsc 0x20, 7               ; does not
    bcf 0x20, 0                 ; 0x82
    movlw 2
    call table
    movwf 0x23                  ; 0x33
    movlw high far
    movwf PCLATH
    call far
    clrf PCLATH
    movwf 0x24                  ; 0x5B
done: goto done
table: addwf PCL, f
    retlw 0x11
    retlw 0x22
    retlw 0x33
    org 0x900
far: movlw 0x5a
    call near
    return
near: addlw 1
    return
