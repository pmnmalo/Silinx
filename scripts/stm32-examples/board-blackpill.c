/* board.c: the shield on a Black Pill (its STM32F411CE at 16 MHz, its internal oscillator, the HSI): LD0..LD7 on
 * PB3..PB10, BTN0..BTN3 on PA4..PA7, SW0..SW3 on PB12..PB15, the LCD's RS on PB0, E on PB1, D4..D7 on PA1, PA2, PA3 and
 * PA8 (PA0 its KEY's, PB2 its BOOT1's); its USB serial port USART1 (PA9 TX, PA10 RX: a USB-serial adapter's, its
 * bootloader's) at 9600 8N1. */
#include "stm32.h"
#include "shield.h"
#include "board.h"

void board_init(void) {
  RCC->AHB1ENR |= RCC_AHB1ENR_GPIOAEN | RCC_AHB1ENR_GPIOBEN | RCC_AHB1ENR_GPIOCEN;
  RCC->APB2ENR |= RCC_APB2ENR_USART1EN;
  GPIOB->MODER = (GPIOB->MODER & ~0xFF3FFFCFUL) | 0x00155545UL;   /* PB0, PB1, PB3..PB10 outputs; PB12..PB15 inputs */
  GPIOB->PUPDR = (GPIOB->PUPDR & ~0xFF000300UL) | 0xAA000000UL;   /* the inputs pulled down: off with no shield (PB4's JTAG pull-up off) */
  GPIOA->PUPDR = (GPIOA->PUPDR & ~0x0000FF00UL) | 0x0000AA00UL;   /* PA4..PA7: inputs pulled down */
  GPIOA->AFR[1] = (GPIOA->AFR[1] & ~0x00000FF0UL) | 0x00000770UL; /* AF7: USART1 */
  GPIOA->MODER = (GPIOA->MODER & ~0x003FFFFCUL) | 0x00290054UL;   /* PA1..PA3, PA8 outputs; PA9, PA10: alternate function */
  GPIOC->BSRR = 1UL << 13;                                        /* PC13, the board's LED, on at 0: off */
  GPIOC->MODER = (GPIOC->MODER & ~(3UL << 26)) | (1UL << 26);     /* PC13 an output */
  USART1->BRR = (16000000 + 9600 / 2) / 9600;
  USART1->CR1 = USART_CR1_UE | USART_CR1_TE | USART_CR1_RE | USART_CR1_RXNEIE;
  NVIC_EnableIRQ(USART1_IRQn);
}

void leds(uint32_t v) { GPIOB->BSRR = ((v & 0xFF) << 3) | ((~v & 0xFF) << 19); }
void own_led(int on) { GPIOC->BSRR = on ? 1UL << 29 : 1UL << 13; }   /* the LED on PC13, on at 0 */
int sw(int i) { return (GPIOB->IDR >> (12 + i)) & 1; }
uint32_t board_buttons(void) { return (GPIOA->IDR >> 4) & 15; }

void board_lcd(int rs, int e, uint32_t d) {
  GPIOA->BSRR = ((d & 7) << 1) | ((~d & 7) << 17) | ((d & 8) ? 1UL << 8 : 1UL << 24);
  GPIOB->BSRR = (rs ? 1UL : 1UL << 16) | (e ? 2UL : 2UL << 16);
}

void board_putc(int c) {
  while (!(USART1->SR & USART_SR_TXE)) { }
  USART1->DR = (uint32_t) c & 0xFF;
}

void USART1_IRQHandler(void) { board_received((int) (USART1->DR & 0xFF)); }
