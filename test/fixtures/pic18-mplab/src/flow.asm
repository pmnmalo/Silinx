; Silinx's PIC18F452 oracle program (#10878): the branches on each flag taken and not, the skips over one word and over
; two, the compares, CALL and RETURN with the fast register stack, RCALL, RETLW, PUSH and POP, the PC written through PCL.
; Copyright 2026 Pedro Maló, MIT.
    watch TOSL TOSH PCLATH
    clrf 0x00
    bcf STATUS, 0
    bc bad
    bnc l1
    bra bad
l1: bsf STATUS, 0
    bnc bad
    bc l2
    bra bad
l2: bsf STATUS, 2
    bnz bad
    bz l3
    bra bad
l3: bsf STATUS, 4
    bnn bad
    bn l4
    bra bad
l4: bsf STATUS, 3
    bnov bad
    bov l5
    bra bad
l5: movlw 0
    movwf STATUS                ; (CLRF would set Z)
    bz bad
    bn bad
    bov bad
    bnz l6
    bra bad
l6: bnn l7
    bra bad
l7: bnov l8
    bra bad
l8: movlw 3
    movwf 0x01
l9: incf 0x00, f
    decfsz 0x01, f
    bra l9
    movlw 0xfe
    movwf 0x01
l10: incfsz 0x01, f
    bra l10
    dcfsnz 0x01, f              ; 0xFF: skips
    goto bad                    ; (two words)
    infsnz 0x01, f              ; 0x00: does not
    bra l11
    goto bad
l11: movlw 5
    movwf 0x02
    cpfseq 0x02
    goto bad
    cpfsgt 0x02                 ; does not
    bra l12
    goto bad
l12: movlw 6
    cpfslt 0x02
    goto bad
    tstfsz 0x01
    goto bad
    btfss 0x02, 0
    goto bad
    btfsc 0x02, 1
    goto bad
    movlw 0x11
    call fast, 1
    movwf 0x03                  ; 0x11
    call slow
    movwf 0x04                  ; 0x22
    rcall near
    movwf 0x05                  ; 0x33
    movlw high table
    movwf PCLATH
    movlw 4                     ; (bytes)
    call table
    movwf 0x06                  ; 0x66
    push
    pop
    rcall drop
back: clrf PCLATH
    goto done
fast: movlw 0x99
    clrf STATUS
    return 1
slow: movlw 0x22
    return
near: retlw 0x33
drop: pop                       ; no return to it
    bra back
bad: setf 0x0f
    bra bad
done: bra done
    org 0x400
table: addwf PCL, f
    retlw 0x44
    retlw 0x55
    retlw 0x66
