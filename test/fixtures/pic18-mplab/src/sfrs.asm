; Silinx's PIC18F452 oracle program (#10878): the special function registers written with ones: the bits each has.
; Copyright 2026 Pedro Maló, MIT.
    watch INTCON2 INTCON3 T1CON T2CON T3CON PR2 PIE1 PIE2 IPR1 IPR2 PIR1 PIR2 TRISA TRISE TBLPTRU PCLATU WDTCON SSPADD ADCON1
    movlw 0xff
    movwf INTCON2
    movwf INTCON3
    movwf PR2
    movwf PIE1
    movwf PIE2
    movwf IPR1
    movwf IPR2
    movwf PIR1
    movwf PIR2
    movwf TRISA
    movwf TBLPTRU
    movwf PCLATU
    movwf BSR
    movwf STATUS
    movwf SSPADD
    movwf ADCON1
    clrf PCLATU
    clrf BSR
    clrf STATUS
    movlw 0xfe                  ; (the timers off)
    movwf T1CON
    movwf T3CON
    movlw 0xfb
    movwf T2CON
    movlw 0xef                  ; (not the Parallel Slave Port)
    movwf TRISE
    movlw 0xfe
    movwf WDTCON                ; (the watchdog off)
    movwf FSR0H
    movwf PRODH
done: bra done
