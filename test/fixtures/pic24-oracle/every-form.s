; every-form.s: every instruction form and directive of silinx-pic24's assembler (#5936), in xc16-as's syntax: assembled
; and linked by XC16 (xc16-as, xc16-ld, xc16-bin2hex) and by Silinx's assembler, the same program words, word for word
; (test/xc16-pic24-oracle.test.js). Never run: its words are compared, not its behaviour.
    .include "p24FJ1024GB610.inc"
    config __FWDT, FWDTEN_OFF
    config __FICD, JTAGEN_OFF
    config __FOSCSEL, FNOSC_FRC
    .equ   FIVE, 5
    .set   MASK, (1 << 3) | 0b0101
    .global __reset
    .globl __T1Interrupt

; ---- the data memory: .bss and .nbss, .space and .skip
    .bss
var:    .space 2
pair:   .space 4
    .section .nbss, bss, near
buf:    .skip 8

    .text
__reset:
; ---- the linker's names: the stack's start, after the data memory's sections, and its limit (#10685)
    mov #__SP_init, w15
    mov #__SPLIM_init, w0
    mov w0, SPLIM
; ---- ADD, ADDC, SUB, SUBB, AND, XOR, IOR: f {,WREG}; #lit10, Wn; Wb, #lit5, Wd; Wb, Ws, Wd
    add var
    add var, WREG
    add.b var
    add #1023, w1
    add.b #255, w1
    add.b #-1, w1
    add w1, #31, w3
    add w1, w2, w3
    add w1, [w2], [w3]
    add w1, [w2++], [w3--]
    add.b w1, [--w2], [++w3]
    add w1, [w2--], [w3++]
    addc var
    addc #FIVE, w2
    addc w1, #FIVE, w2
    addc w1, w2, w3
    sub var, WREG
    sub #10, w2
    sub.b w1, #3, w2
    sub w1, [w2], w3
    subb var
    subb #10, w2
    subb w1, w2, w3
    and var
    and #MASK, w2
    and w1, #7, w2
    and.b w1, w2, w3
    xor var, WREG
    xor #0x3ff, w2
    xor w1, w2, [w3]
    ior var
    ior #0x100, w2
    ior w1, #1, w2
    ior w1, [w2++], w3
; ---- SUBR, SUBBR: f {,WREG}; Wb, #lit5, Wd; Wb, Ws, Wd
    subr var
    subr var, WREG
    subr w1, #4, w2
    subr w1, w2, w3
    subbr var
    subbr w1, #4, w2
    subbr.b w1, [w2], w3
; ---- INC, INC2, DEC, DEC2, NEG, COM: f {,WREG}; Ws, Wd
    inc var
    inc var, WREG
    inc.b var
    inc w1, w2
    inc [w1++], [w2]
    inc2 var
    inc2 w1, w2
    dec var, WREG
    dec w1, [w2--]
    dec2 var
    dec2 [w1], w2
    neg var
    neg w1, w2
    com var, WREG
    com.b w1, w2
; ---- CLR, SETM: f; WREG; Wd
    clr var
    clr.b var
    clr WREG
    clr w1
    clr [w1++]
    setm var
    setm WREG
    setm w2
    setm.b [w2]
; ---- SL, LSR, ASR, RLC, RLNC, RRC, RRNC: f {,WREG}; Ws, Wd; SL / LSR / ASR Wb, Wns, Wnd and Wb, #lit4, Wnd
    sl var
    sl var, WREG
    sl w1, w2
    sl [w1], [w2++]
    sl w1, w2, w3
    sl w1, #15, w3
    lsr var
    lsr.b w1, w2
    lsr w1, w2, w3
    lsr w1, #4, w3
    asr var, WREG
    asr w1, w2
    asr w1, w2, w3
    asr w1, #1, w3
    rlc var
    rlc w1, w2
    rlnc var, WREG
    rlnc w1, w2
    rrc var
    rrc.b w1, w2
    rrnc var
    rrnc [w1], w2
; ---- CP, CPB: f; Wb, #lit5; Wb, Ws; CP0: f; Ws; CPSGT, CPSLT, CPSNE, CPSEQ
    cp var
    cp.b var
    cp w1, #FIVE
    cp w1, w2
    cp.b w1, [w2++]
    cpb var
    cpb w1, #31
    cpb w1, [w2]
    cp0 var
    cp0 w1
    cp0.b [w1--]
    cpsgt w1, w2
    cpslt w1, w2
    cpsne w1, w2
    cpseq.b w1, w2
; ---- BSET, BCLR, BTG: f, #bit4; Ws, #bit4; BTST, BTSTS (.C / .Z); BTST Ws, Wb; BSW; BTSS, BTSC
    bset var, #3
    bset.b var+1, #2
    bset var+1, #12
    bset var, #15
    bset w1, #4
    bset.b [w1], #7
    bclr var, #0
    bclr w1, #12
    btg var, #9
    btg [w1++], #1
    btst var, #3
    btst.c w1, #3
    btst.z w1, #3
    btst.c w1, w2
    btst.z [w1], w2
    btsts var, #6
    btsts.c w1, #6
    btsts.z w1, #6
    btss var, #2
    btss w1, #10
    btsc var, #11
    btsc [w1], #0
    bsw.c w1, w2
    bsw.z [w1], w2
; ---- MOV: f {,WREG}; f, Wnd; Wns, f; WREG, f; #lit16, Wnd; #lit8, Wnd; [Ws+Slit10], Wnd; Wns, [Wd+Slit10]; Ws, Wd;
;      [Ws+Wb]; MOV.D
    mov var
    mov var, WREG
    mov.b var, WREG
    mov var, w1
    mov w1, var
    mov WREG, var
    mov.b WREG, var
    mov w2, TRISA
    mov PORTA, w3
    mov #0x1234, w1
    mov #-1, w1
    mov #var, w2
    mov.b #0x12, w1
    mov.b #'A', w1
    mov.b #-128, w1
    mov #tblpage(table), w0
    mov #tbloffset(table), w1
    mov #handle(sub), w2
    mov [w1+4], w2
    mov w2, [w1-4]
    mov [w1+1022], w2
    mov.b [w1+3], w2
    mov.b w2, [w1-511]
    mov w1, w2
    mov [w1++], [w2--]
    mov.b [--w1], [++w2]
    mov [w1+w3], w2
    mov w2, [w1+w3]
    mov [w1+w3], [w2+w3]
    mov.d w2, w4
    mov.d [w2], w4
    mov.d [w2++], w4
    mov.d w4, [w2]
    mov.d w4, [--w2]
; ---- PUSH, POP: f; Ws / Wd; .D; .S
    push var
    pop var
    push w1
    pop w1
    push [w1++]
    pop [w1]
    push.d w2
    pop.d w2
    push.s
    pop.s
; ---- the program flow
    bra sub
    bra ov, sub
    bra c, sub
    bra geu, sub
    bra z, sub
    bra n, sub
    bra le, sub
    bra lt, sub
    bra leu, sub
    bra nov, sub
    bra nc, sub
    bra ltu, sub
    bra nz, sub
    bra nn, sub
    bra gt, sub
    bra ge, sub
    bra gtu, sub
    bra w1
    rcall sub
    rcall w1
    call sub
    call w1
    goto sub
    goto w1
    repeat #FIVE
    nop                     ; (what REPEAT repeats: not another REPEAT, a DISI, a branch…, which xc16-as refuses)
    repeat #0x3fff
    nop
    repeat w1
    nop
    disi #100
    lnk #8
    ulnk
    nop
    nopr
    clrwdt
    pwrsav #0
    pwrsav #1
    bootswp
    reset
; ---- SE, ZE, FBCL, FF1L, FF1R, SWAP, EXCH, DAW, the table reads and writes, MUL, DIV
    se w1, w2
    se [w1], w2
    ze w1, w2
    ze [w1++], w2
    fbcl w1, w2
    ff1l w1, w2
    ff1r [w1], w2
    swap w1
    swap.b w1
    exch w1, w2
    daw.b w1
    tblrdl [w1], w2
    tblrdl.b [w1++], [w2]
    tblrdh [w1], w2
    tblrdh.b [w1], w2
    tblwtl w2, [w1]
    tblwtl.b w2, [w1++]
    tblwth w2, [w1]
    mul var
    mul.b var
    mul.uu w2, w3, w4
    mul.us w2, w3, w4
    mul.su w2, [w3], w4
    mul.ss w2, [w3++], w4
    mul.uu w2, #31, w4
    mul.su w2, #5, w4
    div.s w2, w3
    div.u w2, w3
    div.sw w2, w3
    div.uw w2, w3
    div.sd w2, w4
    div.ud w2, w4
; ---- a subroutine, RETURN, RETLW, an interrupt's handler (its vector), RETFIE
sub:
    retlw #1023, w0
    retlw.b #255, w0
    retlw.b #-1, w0
    return
__T1Interrupt:
    bclr IFS0, #T1IF
    retfie
; ---- raw words: .word, .pword (expressions: labels, '.', arithmetic), .align
table:
    .word 0x1234, FIVE * 2, -1
    .word sub - __reset
    .pword 0x123456, sub
    .pword .
    .align 4
    nop
    .org 0x400
    nop
    .end
    nop
