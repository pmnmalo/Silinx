/* unsigned swap(unsigned word): the bytes of a word, the other way round */
#define WORD $a0
    .set    noreorder
    .text
    .globl  swap
    .ent    swap
swap:
    wsbh    $v0, WORD
    jr      $ra
    rotr    $v0, $v0, 16
    .end    swap
