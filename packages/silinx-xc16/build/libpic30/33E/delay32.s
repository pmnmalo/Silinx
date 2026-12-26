; Silinx (@silinx/xc16, #11044): __delay32(unsigned long cycles), <libpic30.h>'s delay, on the dsPIC33E, whose changes of the
; PC take longer than the PIC24F's (../delay32.s): the call takes max(cycles, 21) instruction cycles, from its CALL (4) to its
; RETURN's end (6), the argument in W1:W0, W2 and W3 used. Silinx's own code; not timed against XC16's.
;   cycles >= 21: W3:W2 = cycles - 21, counted down by 6 a turn (6 cycles; the last 3), then its remainder (0 to 5) as
;     as many NOPs, BRA W2 jumping over the rest: 4 + 3 + (6q + 3) + 1 + 4 + r + 6 = cycles (cycles - 21 = 6q + r);
;   cycles < 21 (the borrow): 21.
        .text
        .global ___delay32
___delay32:
        sub     w0, #21, w2
        subb    w1, #0, w3
        bra     nc, 2f
1:      sub     w2, #6, w2
        subb    w3, #0, w3
        bra     c, 1b
        com     w2, w2              ; 5 - r: the NOPs jumped over
        bra     w2
        nop
        nop
        nop
        nop
        nop
        return
2:      nop
        nop
        nop
        nop
        nop
        return
