; Silinx's PIC16F628A oracle program (#10878): the data EEPROM: the .hex's bytes read by EECON1's RD, a write begun by the
; sequence of EECON2 (WR stays 1 while it goes on; its end, thousands of steps later, is not traced).
; Copyright 2026 Pedro Maló, MIT.
    watch EEADR EEDATA EECON1 PIR1
    bsf STATUS, 5
    clrf EEADR
    bsf EECON1, 0
    movf EEDATA, w
    movwf 0xa0                  ; 0xC3
    movlw 0x7f                  ; the last one
    movwf EEADR
    bsf EECON1, 0
    movf EEDATA, w
    movwf 0xa1                  ; 0x5A
    movlw 1
    movwf EEADR
    movlw 0x77
    movwf EEDATA
    bsf EECON1, 2               ; WREN
    movlw 0x55
    movwf EECON2
    movlw 0xaa
    movwf EECON2
    bsf EECON1, 1               ; WR
    nop
    bcf EECON1, 2
    movf 0xa0, w
    bcf STATUS, 5
    movwf 0x20
    bsf STATUS, 5
    movf 0xa1, w
    bcf STATUS, 5
    movwf 0x21
done: goto done
    org 0x2100
    dw 0xc3
    org 0x217f
    dw 0x5a
