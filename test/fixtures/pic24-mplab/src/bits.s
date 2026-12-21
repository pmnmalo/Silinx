; Silinx's PIC24 oracle program (#5483): the bit instructions on W registers and file registers, and the skips that
; test a bit (over a one-word and a two-word instruction). Copyright 2026 Pedro Maló, MIT.
    .section __FICD.sec, code
    .pword 0xffffdf                 ; (FICD: the JTAG port off)
    .section __FWDT.sec, code
    .pword 0xffff9f                 ; (FWDT: the watchdog off)
    .bss
v:  .space 2
    .text
    .global _main
    .global _done
_main:
    mov #0x00f0, w0
    bset w0, #0
    bclr w0, #4
    btg w0, #15
    btst.c w0, #15
    btst.z w0, #1
    mov #3, w1
    btst.c w0, w1
    btst.z w0, w1
    btsts.z w0, #2
    btsts.c w0, #9
    bsw.c w0, w1
    bsw.z w0, w1
    clr v
    bset v, #3
    bset.b v+1, #2
    btg v, #9
    bclr v, #3
    btst v, #9
    btsts v, #6
    mov #v, w2
    btg [w2], #1
    btst.z [w2], w1
    clr w3
    clr w4
    btss w0, #0
    inc w3, w3                      ; skipped
    btsc w0, #0
    inc w3, w3
    btss v, #9
    goto 1f                         ; a two-word instruction skipped
    inc w4, w4
1:  btsc v, #11
    goto 2f
    inc w4, w4
2:  btsc w0, #1
    inc w4, w4
_done:
    bra _done
