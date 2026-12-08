; Silinx (@silinx/xc16, #5938): __delay32(unsigned long cycles), <libpic30.h>'s delay, as XC16's libpic30 times it: the
; call takes max(cycles, 12) instruction cycles, from its CALL (2) to its RETURN's end (3), the argument in W1:W0 (XC16's
; ABI), W2 and W3 used (the caller's to save). Silinx's own code, timed by XC16's build (build/oracle-libc/delays/).
;   cycles >= 14: W3:W2 = cycles - 14, counted down by 4 a turn (4 cycles; the last 3), then its remainder (0 to 3) as
;     as many NOPs, BRA W2 jumping over the rest: 2 + 3 + (4q + 3) + 1 + 2 + r + 3 = cycles (cycles - 14 = 4q + r);
;   cycles < 14 (the borrow): 12 cycles, 13 for 13.
        .text
        .global ___delay32
___delay32:
        sub     w0, #14, w2
        subb    w1, #0, w3
        bra     nc, 2f
1:      sub     w2, #4, w2
        subb    w3, #0, w3
        bra     c, 1b
        com     w2, w2              ; 3 - r: the NOPs jumped over
        bra     w2
        nop
        nop
        nop
        return
2:      inc     w2, w2              ; zero for 13
        bra     nz, 3f
        nop
        nop
3:      return
