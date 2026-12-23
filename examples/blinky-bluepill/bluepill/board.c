/* board.c: the shield on a Blue Pill (its STM32F103C8 at 8 MHz, its internal oscillator, the HSI): LD0..LD7 on
 * PB8..PB15, BTN0..BTN3 on PA4..PA7, SW0..SW3 on PA0..PA3, the LCD's RS on PB0, E on PB1, D4..D7 on PB5, PB6, PB7 and
 * PA8 (PB3 and PB4 left to its JTAG); its USB serial port USART1 (PA9 TX, PA10 RX: a USB-serial adapter's, its
 * bootloader's) at 9600 8N1. */
#include "stm32.h"
#include "shield.h"
#include "board.h"

void board_init(void) {
  RCC->APB2ENR |= RCC_APB2ENR_IOPAEN | RCC_APB2ENR_IOPBEN | RCC_APB2ENR_IOPCEN | RCC_APB2ENR_USART1EN;
  GPIOB->CRH = 0x22222222UL;                                       /* PB8..PB15: outputs, push-pull, 2 MHz */
  GPIOB->CRL = (GPIOB->CRL & 0x000FFF00UL) | 0x22200022UL;         /* PB0, PB1, PB5..PB7: outputs */
  GPIOA->BSRR = 0xFFUL << 16;
  GPIOA->CRL = 0x88888888UL;                                       /* PA0..PA7: inputs pulled down, off with no shield */
  GPIOC->BSRR = 1UL << 13;                                         /* PC13, the board's LED, on at 0: off */
  GPIOC->CRH = (GPIOC->CRH & ~0x00F00000UL) | 0x00200000UL;        /* PC13 an output */
  GPIOA->CRH = (GPIOA->CRH & ~0x00000FFFUL) | 0x000004B2UL;        /* PA8 an output, PA9 USART1's TX, PA10 its RX */
  USART1->BRR = (8000000 + 9600 / 2) / 9600;
  USART1->CR1 = USART_CR1_UE | USART_CR1_TE | USART_CR1_RE | USART_CR1_RXNEIE;
  NVIC_EnableIRQ(USART1_IRQn);
}

void leds(uint32_t v) { GPIOB->BSRR = ((v & 0xFF) << 8) | ((~v & 0xFF) << 24); }
void own_led(int on) { GPIOC->BSRR = on ? 1UL << 29 : 1UL << 13; }   /* the LED on PC13, on at 0 */
int sw(int i) { return (GPIOA->IDR >> i) & 1; }
uint32_t board_buttons(void) { return (GPIOA->IDR >> 4) & 15; }

void board_lcd(int rs, int e, uint32_t d) {
  GPIOB->BSRR = (rs ? 1UL : 1UL << 16) | (e ? 2UL : 2UL << 16)
    | ((d & 7) << 5) | ((~d & 7) << 21);
  GPIOA->BSRR = (d & 8) ? 1UL << 8 : 1UL << 24;
}

void board_putc(int c) {
  while (!(USART1->SR & USART_SR_TXE)) { }
  USART1->DR = (uint32_t) c & 0xFF;
}

void USART1_IRQHandler(void) { board_received((int) (USART1->DR & 0xFF)); }
