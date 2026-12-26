; Silinx's PIC16F628A oracle program (#10878): the comparators against the voltage reference, their inputs at 0 V: the
; modes, the outputs inverted, CMIF at a change; the flag stays until CMCON is read.
; Copyright 2026 Pedro Maló, MIT.
    watch VRCON PIR1 TRISA
    bsf STATUS, 5
    movlw 0xaf                  ; VREN, VRR, 15/24 of VDD
    movwf VRCON
    bcf STATUS, 5
    movlw 0x02                  ; four inputs, both + inputs the reference
    movwf CMCON
    nop
    movf CMCON, w
    movwf 0x20                  ; 0xC2
    bcf PIR1, 6
    movlw 0x32                  ; both inverted
    movwf CMCON
    nop
    nop
    movf CMCON, w
    movwf 0x21                  ; 0x32
    bcf PIR1, 6
    movlw 0x2a                  ; CIS: RA3 and RA2; C2 inverted
    movwf CMCON
    nop
    movf CMCON, w
    movwf 0x22                  ; 0x6A
    movlw 0x07                  ; off
    movwf CMCON
    nop
    movf CMCON, w
    movwf 0x23                  ; 0x07
    bsf STATUS, 5
    clrf VRCON
done: goto done
