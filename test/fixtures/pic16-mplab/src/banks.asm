; Silinx's PIC16F877A oracle program (#5506): the banks: RP1 and RP0, the registers seen from every bank,
; INDF through IRP and FSR, INDF through itself.
; Copyright 2026 Pedro Maló, MIT.
    config 0x3f3a               ; HS; the watchdog, the brown-out reset and low-voltage programming off
    movlw 0x11
    movwf 0x70
    bsf STATUS, 5               ; bank 1
    movwf 0xa0
    incf 0x70, f                ; (0x70 from any bank)
    bsf STATUS, 6               ; bank 3
    movwf 0x190
    bcf STATUS, 5               ; bank 2
    movwf 0x110
    movf 0x70, w
    bcf STATUS, 6               ; bank 0
    movwf 0x20                  ; 0x12
    movlw 0x21
    movwf FSR
fill: movf FSR, w               ; 0x21 to 0x27: each its own address
    movwf INDF
    incf FSR, f
    btfss FSR, 3
    goto fill
    movlw 0xa0
    movwf FSR
    movf INDF, w
    movwf 0x28                  ; 0x11
    bsf STATUS, 7               ; IRP: banks 2 and 3
    movlw 0x10
    movwf FSR
    incf INDF, f
    movf INDF, w
    movwf 0x29                  ; 0x12
    movlw 0x90
    movwf FSR
    movf INDF, w
    movwf 0x2a                  ; 0x11
    bcf STATUS, 7
    clrf FSR
    movf INDF, w                ; INDF itself: 0
    movwf 0x2b
done: goto done
