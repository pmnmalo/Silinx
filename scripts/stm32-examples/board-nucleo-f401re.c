/* board.c: the shield on a Nucleo-F401RE (its STM32F401RE at 16 MHz, its internal oscillator, the HSI): LD0..LD7 on
 * PC0..PC7, BTN0..BTN3 on PB4..PB7, SW0..SW3 on PB12..PB15, the LCD's RS on PB0, E on PB1, D4..D7 on PC8..PC11; its
 * USB serial port USART2 (PA2 TX, PA3 RX: its ST-Link's virtual COM port) at 9600 8N1. */
#include "stm32.h"
#include "shield.h"
#include "board.h"

void board_init(void) {
  RCC->AHB1ENR |= RCC_AHB1ENR_GPIOAEN | RCC_AHB1ENR_GPIOBEN | RCC_AHB1ENR_GPIOCEN;
  RCC->APB1ENR |= RCC_APB1ENR_USART2EN;
  GPIOC->MODER = (GPIOC->MODER & ~0x00FFFFFFUL) | 0x00555555UL;   /* PC0..PC11: outputs */
  GPIOB->MODER = (GPIOB->MODER & ~0xFF00FF0FUL) | 0x00000005UL;   /* PB0, PB1 outputs; PB4..PB7, PB12..PB15 inputs */
  GPIOB->PUPDR = (GPIOB->PUPDR & ~0x0000FF00UL) | 0x0000AA00UL;   /* PB4..PB7 pulled down, as the shield's (PB4's JTAG pull-up off) */
  GPIOA->MODER = (GPIOA->MODER & ~0x000000F0UL) | 0x000000A0UL;   /* PA2, PA3: alternate function */
  GPIOA->AFR[0] = (GPIOA->AFR[0] & ~0x0000FF00UL) | 0x00007700UL; /* AF7: USART2 */
  USART2->BRR = (16000000 + 9600 / 2) / 9600;
  USART2->CR1 = USART_CR1_UE | USART_CR1_TE | USART_CR1_RE | USART_CR1_RXNEIE;
  NVIC_EnableIRQ(USART2_IRQn);
}

void leds(uint32_t v) { GPIOC->BSRR = (v & 0xFF) | ((~v & 0xFF) << 16); }
int sw(int i) { return (GPIOB->IDR >> (12 + i)) & 1; }
uint32_t board_buttons(void) { return (GPIOB->IDR >> 4) & 15; }

void board_lcd(int rs, int e, uint32_t d) {
  GPIOC->BSRR = ((d & 15) << 8) | ((~d & 15) << 24);
  GPIOB->BSRR = (rs ? 1UL : 1UL << 16) | (e ? 2UL : 2UL << 16);
}

void board_putc(int c) {
  while (!(USART2->SR & USART_SR_TXE)) { }
  USART2->DR = (uint32_t) c & 0xFF;
}

void USART2_IRQHandler(void) { board_received((int) (USART2->DR & 0xFF)); }
