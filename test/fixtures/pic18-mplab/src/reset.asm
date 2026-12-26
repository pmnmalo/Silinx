; Silinx's PIC18F452 oracle program (#10878): RESET: what it leaves and what it clears, RCON's RI; the RAM as it was.
; Copyright 2026 Pedro Maló, MIT.
    watch RCON TRISB LATB T1CON T2CON
    btfss RCON, 4               ; RI: 0 after it
    bra after
    movlw 0x3c
    movwf 0x00
    clrf TRISB
    movwf LATB
    movwf T2CON
    movlw 0x30
    movwf T1CON
    movlb 3
    lfsr 1, 0x345
    reset
after: incf 0x01, f
    bsf RCON, 4
done: bra done
