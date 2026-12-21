; Silinx's PIC24 oracle program (#5483): the moves in every addressing mode (register direct and indirect, post- and
; pre-increment and decrement, register offset, literal offset, file register, literal), the doubles, the stack (PUSH,
; POP, LNK, ULNK), SWAP and EXCH, the table reads, the table writes to the write latches (TBLPAG 0xFA, DS30010074
; section 5), and a program-space read through the EDS window. Copyright 2026 Pedro Maló, MIT.
    .section __FICD.sec, code
    .pword 0xffffdf                 ; (FICD: the JTAG port off)
    .section __FWDT.sec, code
    .pword 0xffff9f                 ; (FWDT: the watchdog off)
    .bss
v:  .space 2
buf: .space 32
    .text
    .global _main
    .global _done
_main:
    mov #buf, w1
    mov #0x1111, w0
    mov w0, [w1]
    mov #0x2222, w0
    mov w0, [w1++]
    mov w0, [++w1]
    mov w0, [w1--]
    mov w0, [--w1]
    mov #4, w2
    mov [w1+w2], w3
    mov w3, [w1+w2]
    mov [w1+6], w4
    mov w4, [w1+8]
    mov.b [w1+3], w5
    mov.b w5, [w1+9]
    mov #buf+16, w2
    mov [w1++], [w2++]
    mov.b [--w1], [++w2]           ; (byte pointers: W1, W2 odd)
    mov #buf, w1
    mov #buf+16, w2
    mov #0x1234, w0
    mov w0, v
    mov v, w5
    mov v, WREG
    mov.b v, WREG
    mov.b WREG, v+1
    mov #-1, w7
    mov.b #0x12, w7
    mov.d w0, w8
    mov.d [w1], w8
    mov.d w8, [w2]
    mov.d [w2++], w10
    mov.d w10, [--w2]
    swap w8
    swap.b w9
    exch w3, w4
    push w3
    push v
    push.d w8
    pop.d w10
    pop v
    pop w12
    push [w1++]
    pop [w2]
    lnk #8
    mov #0x5a5a, w0
    mov w0, [w14+2]
    ulnk
    mov #tblpage(table), w0
    mov w0, TBLPAG
    mov #tbloffset(table), w1
    tblrdl [w1], w2
    tblrdh [w1], w3
    mov #buf, w4
    tblrdl.b [w1++], [w4++]
    tblrdl.b [w1], [w4]
    tblrdh.b [w1], w5
    mov #0xfa, w0                   ; the write latches (TBLWT: no NVMCON operation follows)
    mov w0, TBLPAG
    clr w1
    mov #0x1234, w2
    tblwtl w2, [w1]
    mov #0x56, w2
    tblwth w2, [w1]
    tblwtl.b w2, [w1++]
    nopr
    mov #0x200, w0                  ; the EDS window on the program memory's lower words (DSRPAG 0x200)
    mov w0, _DSRPAG
    mov #tbloffset(table), w1
    bset w1, #15
    mov [w1], w6
    mov.b [w1+3], w7
    mov #1, w0
    mov w0, _DSRPAG
_done:
    bra _done
table:
    .pword 0x123456, 0xabcdef
