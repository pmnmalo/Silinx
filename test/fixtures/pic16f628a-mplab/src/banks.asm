; Silinx's PIC16F628A oracle program (#10878): its RAM in banks 0, 1 and 2, the common bytes from every bank, the
; addresses that hold nothing, INDF through IRP and FSR.
; Copyright 2026 Pedro Maló, MIT.
    movlw 0x31
    movwf 0x70
    bsf STATUS, 5               ; bank 1
    movwf 0xa0
    movwf 0xef
    incf 0x70, f
    bsf STATUS, 6               ; bank 3: the common bytes alone
    movwf 0x1a0
    incf 0x70, f
    movf 0x1a0, w
    bcf STATUS, 5               ; bank 2
    movwf 0x120
    movlw 0x42
    movwf 0x14f                 ; its last byte
    movwf 0x150                 ; past it
    movf 0x150, w
    incf 0x70, f
    bcf STATUS, 6
    movwf 0x20                  ; 0x00
    movf 0x70, w
    movwf 0x21                  ; 0x34
    movlw 0xef
    movwf FSR
    movf INDF, w
    movwf 0x22                  ; 0x31
    bsf STATUS, 7
    movlw 0x4f
    movwf FSR
    movf INDF, w
    movwf 0x23                  ; 0x42
    movlw 0xa0
    movwf FSR
    movf INDF, w
    movwf 0x24                  ; 0x00
    movlw 0xf0
    movwf FSR
    movf INDF, w
    bcf STATUS, 7
    movwf 0x25                  ; 0x34
done: goto done
