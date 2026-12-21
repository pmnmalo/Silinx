; Silinx's PIC24 oracle program (#5483, #5481): the ports. PORTA's LEDs' pins (RA0-RA7) outputs, LATA written and read
; back through PORTA, their bits toggled; PORTB's pins analog (ANSB) and digital, read as inputs. Copyright 2026
; Pedro Maló, MIT.
    .section __FICD.sec, code
    .pword 0xffffdf                 ; (FICD: the JTAG port off)
    .section __FWDT.sec, code
    .pword 0xffff9f                 ; (FWDT: the watchdog off)
    .text
    .global _main
    .global _done
_main:
    clr ANSA
    mov #0xff00, w0
    mov w0, TRISA
    mov #0x00a5, w0
    mov w0, LATA
    mov PORTA, w1
    btg LATA, #0
    btg LATA, #7
    mov LATA, w2
    mov PORTA, w3
    com.b LATA
    mov PORTA, w4
    setm TRISA
    mov PORTA, w5
    mov TRISB, w6
    mov ANSB, w7
    mov PORTB, w8
    clr ANSB
    mov PORTB, w9
    mov #0x0f, w0
    mov w0, ODCA
    mov ODCA, w10
_done:
    bra _done
