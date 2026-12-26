/* Silinx's start-up code for the PIC32MX (@silinx/mips-gcc, #11103), written from the PIC32 family manual's sections 2 (the
 * CPU, DS61113E) and 8 (interrupts, DS61108E): the stack, the C data, the interrupts by vector, main; and the code that an
 * interrupt handler, a plain C function, is called through.
 *
 * The linker script (gen-runtime.mjs) makes the vector table: a vector's slot puts its handler's address in $k0 and jumps to
 * __silinx_interrupt, the general exception's jumps to __silinx_exception. */
    .set    noreorder
    .set    nomips16

/* A context: 16 bytes for the called function's arguments (the o32 convention), then the registers a C function may change. */
#define FRAME   112
#define EPC     96
#define STATUS  100
#define SRSCTL  104

    .macro  each op
    \op     $v0, 20($sp)
    \op     $v1, 24($sp)
    \op     $a0, 28($sp)
    \op     $a1, 32($sp)
    \op     $a2, 36($sp)
    \op     $a3, 40($sp)
    \op     $t0, 44($sp)
    \op     $t1, 48($sp)
    \op     $t2, 52($sp)
    \op     $t3, 56($sp)
    \op     $t4, 60($sp)
    \op     $t5, 64($sp)
    \op     $t6, 68($sp)
    \op     $t7, 72($sp)
    \op     $t8, 76($sp)
    \op     $t9, 80($sp)
    \op     $ra, 84($sp)
    .endm

/* The interrupted code's stack, whichever register set it ran on (priority 7 has the shadow set, its own $sp never set),
 * then its registers; $k1 is Status on leaving. */
    .macro  enter
    .set    noat
    rdpgpr  $sp, $sp
    addiu   $sp, $sp, -FRAME
    mfc0    $k1, $14
    sw      $k1, EPC($sp)
    mfc0    $k1, $12, 2
    sw      $k1, SRSCTL($sp)
    mfc0    $k1, $12
    sw      $k1, STATUS($sp)
    sw      $at, 16($sp)
    each    sw
    mfhi    $t0
    sw      $t0, 88($sp)
    mflo    $t0
    sw      $t0, 92($sp)
    .endm

    .macro  leave
    di
    ehb
    lw      $t0, 88($sp)
    mthi    $t0
    lw      $t0, 92($sp)
    mtlo    $t0
    lw      $at, 16($sp)
    each    lw
    lw      $k1, EPC($sp)
    mtc0    $k1, $14
    lw      $k1, SRSCTL($sp)
    mtc0    $k1, $12, 2
    lw      $k1, STATUS($sp)
    addiu   $sp, $sp, FRAME
    mtc0    $k1, $12
    ehb
    eret
    .set    at
    .endm

/* ---- the reset: the boot flash's first instruction, uncached */
    .section .reset, "ax", @progbits
    .globl  _reset
    .ent    _reset
_reset:
    la      $sp, _stack
    la      $gp, _gp
    la      $t0, __silinx_start
    jr      $t0
    nop
    .end    _reset

/* an exception before the vectors are set (Status's BEV): it stays here */
    .section .bev, "ax", @progbits
    .globl  _bootstrap_exception_handler
_bootstrap_exception_handler:
    b       .
    nop

/* ---- the start: from the program flash */
    .section .text.__silinx_start, "ax", @progbits
    .globl  __silinx_start
    .ent    __silinx_start
__silinx_start:
    la      $t0, __data_load        /* the C data's initial values, from the flash */
    la      $t1, __data_start
    la      $t2, __data_end
    b       2f
    nop
1:  lw      $t3, 0($t0)
    addiu   $t0, $t0, 4
    sw      $t3, 0($t1)
    addiu   $t1, $t1, 4
2:  bne     $t1, $t2, 1b
    nop
    la      $t1, __bss_start        /* zeros */
    la      $t2, __bss_end
    b       4f
    nop
3:  sw      $zero, 0($t1)
    addiu   $t1, $t1, 4
4:  bne     $t1, $t2, 3b
    nop
    la      $t0, _ebase_address     /* the vectors: where they are (EBase, written with BEV set), */
    mtc0    $t0, $15, 1
    ehb
    li      $t0, 0x20               /* 32 bytes each (IntCtl's VS), */
    mtc0    $t0, $12, 1
    ehb
    li      $t0, 0x00800000         /* the interrupts by them (Cause's IV) */
    mtc0    $t0, $13
    ehb
    mfc0    $t0, $12                /* Status: BEV, SR, ERL and EXL off; interrupts are the program's to enable */
    li      $t1, ~0x00500006
    and     $t0, $t0, $t1
    mtc0    $t0, $12
    ehb
    la      $s0, __init_array_start /* the constructors */
    la      $s1, __init_array_end
    b       6f
    nop
5:  lw      $t9, 0($s0)
    jalr    $t9
    addiu   $s0, $s0, 4
6:  bne     $s0, $s1, 5b
    nop
    move    $a0, $zero              /* main(0, NULL) */
    jal     main
    move    $a1, $zero
7:  b       7b                      /* main returned: the program ends here, its interrupts go on */
    nop
    .end    __silinx_start

/* ---- an interrupt: $k0 its handler, called at the request's own priority, so that a higher one may interrupt it */
    .section .text.__silinx_interrupt, "ax", @progbits
    .globl  __silinx_interrupt
    .ent    __silinx_interrupt
__silinx_interrupt:
    enter
    move    $t9, $k0                /* (before another interrupt may take $k0) */
    mfc0    $k0, $13
    ext     $k0, $k0, 10, 6         /* Cause's RIPL */
    ins     $k1, $k0, 10, 6         /* into Status's IPL, */
    ins     $k1, $zero, 1, 4        /* EXL, ERL and UM off */
    mtc0    $k1, $12
    ehb
    jalr    $t9
    nop
    leave
    .end    __silinx_interrupt

/* ---- a general exception: _general_exception_handler(Cause, Status), the program's own if it has one, no interrupt taken
 * meanwhile; it returns to the instruction EPC has (the handler may change it) */
    .section .text.__silinx_exception, "ax", @progbits
    .globl  __silinx_exception
    .ent    __silinx_exception
__silinx_exception:
    enter
    mfc0    $a0, $13
    mfc0    $a1, $12
    jal     _general_exception_handler
    nop
    mfc0    $t0, $14
    sw      $t0, EPC($sp)
    leave
    .end    __silinx_exception

    .section .text._general_exception_handler, "ax", @progbits
    .weak   _general_exception_handler
    .ent    _general_exception_handler
_general_exception_handler:
    b       .
    nop
    .end    _general_exception_handler
