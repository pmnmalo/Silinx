/* board.c: the shield on an Arduino Uno R4 WiFi (its RA4M1 at 48 MHz, its internal oscillator, the HOCO, as Silinx's
 * SystemInit sets it): BTN0..BTN3 on D2..D5 (P104, P105, P106, P107), SW0..SW3 on D6..D9 (P111, P112, P304, P303), the
 * 74HC595s' SER, SRCLK and RCLK on D10..D12 (P103, P411, P410); its serial port SCI9 on P109 (TXD) and P110 (RXD), the
 * ESP32-S3's, which passes it on to the USB, at 9600 8N1. The part has pull-ups, no pull-downs: with no shield its inputs
 * float. */
#include "ra4m1.h"
#include "shield.h"
#include "board.h"

#define PIN(port, n) R_PFS->PORT[port].PIN[n].PmnPFS

void board_init(void) {
  R_MSTP->MSTPCRB &= ~R_MSTP_MSTPCRB_MSTPB22_Msk;              /* SCI9 on */
  R_PORT1->PDR = (uint16_t) ((R_PORT1->PDR & ~0x18F0U) | BOARD_SER | BOARD_LED);   /* P104..P107, P111 and P112: inputs */
  R_PORT3->PDR = (uint16_t) (R_PORT3->PDR & ~0x0018U);         /* P303 and P304: inputs */
  R_PORT4->PDR = (uint16_t) (R_PORT4->PDR | (BOARD_SRCLK | BOARD_RCLK) >> 16);
  R_PFS_Unlock();                                              /* the pins' functions writable */
  PIN(1, 9) = (5UL << R_PFS_PORT_PIN_PmnPFS_PSEL_Pos) | R_PFS_PORT_PIN_PmnPFS_PMR_Msk;    /* TXD9 */
  PIN(1, 10) = (5UL << R_PFS_PORT_PIN_PmnPFS_PSEL_Pos) | R_PFS_PORT_PIN_PmnPFS_PMR_Msk;   /* RXD9 */
  R_PFS_Lock();
  R_SCI9->SMR = 0;                                             /* 8N1, on PCLKA */
  R_SCI9->BRR = (uint8_t) ((BOARD_HZ + 16 * 9600) / (32 * 9600) - 1);
  R_ICU->IELSR[0] = ELC_EVENT_SCI9_RXI;
  NVIC_EnableIRQ(IEL0_IRQn);
  R_SCI9->SCR = R_SCI0_SCR_TE_Msk | R_SCI0_SCR_RE_Msk | R_SCI0_SCR_RIE_Msk;
}

/* BTN0..BTN3 in bits 0..3, SW0..SW3 in bits 4..7 */
uint32_t board_inputs(void) {
  uint32_t p1 = R_PORT1->PIDR, p3 = R_PORT3->PIDR;
  return ((p1 >> 4) & 0x0F) | ((p1 >> 7) & 0x30) | ((p3 << 2) & 0x40) | ((p3 << 4) & 0x80);
}

void board_putc(int c) {
  while (!(R_SCI9->SSR & R_SCI0_SSR_TDRE_Msk)) { }
  R_SCI9->TDR = (uint8_t) c;
}

/* a character received: its link's request cleared, then read */
void IEL0_IRQHandler(void) {
  R_ICU->IELSR[0] &= ~R_ICU_IELSR_IR_Msk;
  board_received(R_SCI9->RDR);
}
