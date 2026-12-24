// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The STM32F4 programs' header (#6647, phase 2): the Nucleo-F401RE's STM32F401RE, the Black Pill's STM32F411CE
// and the Nucleo-F446RE's STM32F446RE (#10122),
// Silinx's own, written from ST's reference manuals RM0368, RM0383 and RM0390 (their memory maps, 2.3; each peripheral's register
// map) and their interrupt vectors (RM0368's table 38, RM0383's table 37: the F401's with SPI5's; RM0390's table 38),
// with the names CMSIS uses (GPIOA->MODER, RCC->AHB1ENR, RCC_AHB1ENR_GPIOAEN, USART2_IRQn…) so that a course's
// register-level code reads the same. A C text, the build's silinx/stm32f4.h (and silinx/stm32.h of an F4 part).
import { STM32_PARTS } from './stm32-parts.js';
import { bits, enumIrqs, SPI_BITS, I2C_BITS } from './stm32-header-lib.js';

const GPIO_BITS = Array.from({ length: 16 }, (_, n) => [
  `GPIO_MODER_MODER${n}`, `(3UL << ${2 * n})`, `GPIO_MODER_MODER${n}_0`, `(1UL << ${2 * n})`, `GPIO_MODER_MODER${n}_1`, `(2UL << ${2 * n})`,
  `GPIO_OTYPER_OT${n}`, `(1UL << ${n})`,
  `GPIO_OSPEEDR_OSPEED${n}`, `(3UL << ${2 * n})`,
  `GPIO_PUPDR_PUPD${n}`, `(3UL << ${2 * n})`, `GPIO_PUPDR_PUPD${n}_0`, `(1UL << ${2 * n})`, `GPIO_PUPDR_PUPD${n}_1`, `(2UL << ${2 * n})`,
  `GPIO_IDR_ID${n}`, `(1UL << ${n})`, `GPIO_ODR_OD${n}`, `(1UL << ${n})`,
  `GPIO_BSRR_BS${n}`, `(1UL << ${n})`, `GPIO_BSRR_BR${n}`, `(1UL << ${n + 16})`,
  `EXTI_IMR_MR${n}`, `(1UL << ${n})`, `EXTI_RTSR_TR${n}`, `(1UL << ${n})`, `EXTI_FTSR_TR${n}`, `(1UL << ${n})`, `EXTI_PR_PR${n}`, `(1UL << ${n})`,
]).flat();

// what the parts' headers differ in: their reference manual, their CMSIS macro, and what a part has besides the STM32F401's:
// its peripherals ([name, type, bus, offset], in the bus's order after the F401's), its RCC's registers (`rcc`), its enable bits and its text
const F4_PARTS = {
  stm32f401re: { name: 'STM32F401', manual: 'RM0368', macro: 'STM32F401xE' },
  stm32f411ce: { name: 'STM32F411', manual: 'RM0383', macro: 'STM32F411xE', more: [['SPI5', 'SPI', 'APB2', '0x5000']], bits: ['RCC_APB2ENR_SPI5EN', 20] },
  // (RM0390's 2.2, 6.3 and 5.4; the peripherals Silinx's emulator runs and the simplest others)
  stm32f446re: {
    name: 'STM32F446', manual: 'RM0390', macro: 'STM32F446xx', f446: true,
    more: [['TIM6', 'TIM', 'APB1', '0x1000'], ['TIM7', 'TIM', 'APB1', '0x1400'], ['TIM12', 'TIM', 'APB1', '0x1800'], ['TIM13', 'TIM', 'APB1', '0x1C00'], ['TIM14', 'TIM', 'APB1', '0x2000'],
      ['USART3', 'USART', 'APB1', '0x4800'], ['UART4', 'USART', 'APB1', '0x4C00'], ['UART5', 'USART', 'APB1', '0x5000'],
      ['TIM8', 'TIM', 'APB2', '0x0400'], ['ADC2', 'ADC', 'APB2', '0x2100'], ['ADC3', 'ADC', 'APB2', '0x2200']],
    bits: ['RCC_APB1ENR_TIM6EN', 4, 'RCC_APB1ENR_TIM7EN', 5, 'RCC_APB1ENR_TIM12EN', 6, 'RCC_APB1ENR_TIM13EN', 7, 'RCC_APB1ENR_TIM14EN', 8,
      'RCC_APB1ENR_USART3EN', 18, 'RCC_APB1ENR_UART4EN', 19, 'RCC_APB1ENR_UART5EN', 20, 'RCC_APB2ENR_TIM8EN', 1, 'RCC_APB2ENR_ADC2EN', 9, 'RCC_APB2ENR_ADC3EN', 10,
      'PWR_CR_ODEN', 16, 'PWR_CR_ODSWEN', 17, 'PWR_CSR_VOSRDY', 14, 'PWR_CSR_ODRDY', 16, 'PWR_CSR_ODSWRDY', 17],
    text: ['#define PWR_CR_VOS           (3UL << 14)', '#define RCC_PLLCFGR_PLLR     (7UL << 28)', '#define RCC_CFGR_SW_PLLR     (3UL << 0)', '#define RCC_CFGR_SWS_PLLR    (3UL << 2)',
      '#define RCC_CFGR_PPRE1_DIV4  (5UL << 10)', '#define RCC_CFGR_PPRE2_DIV2  (4UL << 13)', '#define FLASH_ACR_LATENCY_5WS (5UL << 0)'],
  },
};
const baseLine = ([name, , bus, off]) => `#define ${`${name}_BASE`.padEnd(12)} (${bus}PERIPH_BASE + ${off}UL)\n`;
const defLine = ([name, type]) => `#define ${name.padEnd(6)} ((${type}_TypeDef *) ${name}_BASE)\n`;

/** The header of the STM32F4 part `id` (core/stm32-parts.js): a C text. */
export function stm32F4Header(id) {
  const p = F4_PARTS[id], more = p.more ?? [];
  return String.raw`/* Silinx's header of the STM32F4 (#6647): the ${p.name}'s peripherals as ${p.manual} maps them, with CMSIS's names.
 * Copyright 2026 Pedro Maló, AGPL-3.0-only (Silinx's own). */
#ifndef SILINX_STM32F4_H
#define SILINX_STM32F4_H
#define STM32F4
#define ${p.macro}
#define __NVIC_PRIO_BITS 4U

typedef enum {
${enumIrqs(STM32_PARTS[id].irqs)}
} IRQn_Type;

#include "cortex_m.h"

typedef struct { __IO uint32_t MODER, OTYPER, OSPEEDR, PUPDR, IDR, ODR, BSRR, LCKR, AFR[2]; } GPIO_TypeDef;
typedef struct { __IO uint32_t MEMRMP, PMC, EXTICR[4]; uint32_t RESERVED[2]; __IO uint32_t CMPCR; } SYSCFG_TypeDef;
typedef struct { __IO uint32_t IMR, EMR, RTSR, FTSR, SWIER, PR; } EXTI_TypeDef;
typedef struct {
  __IO uint32_t CR, PLLCFGR, CFGR, CIR, AHB1RSTR, AHB2RSTR${p.f446 ? ', AHB3RSTR; uint32_t RESERVED0' : '; uint32_t RESERVED0[2]'};
  __IO uint32_t APB1RSTR, APB2RSTR; uint32_t RESERVED1[2];
  __IO uint32_t AHB1ENR, AHB2ENR${p.f446 ? ', AHB3ENR; uint32_t RESERVED2' : '; uint32_t RESERVED2[2]'};
  __IO uint32_t APB1ENR, APB2ENR; uint32_t RESERVED3[2];
  __IO uint32_t AHB1LPENR, AHB2LPENR${p.f446 ? ', AHB3LPENR; uint32_t RESERVED4' : '; uint32_t RESERVED4[2]'};
  __IO uint32_t APB1LPENR, APB2LPENR; uint32_t RESERVED5[2];
  __IO uint32_t BDCR, CSR; uint32_t RESERVED6[2];
  __IO uint32_t SSCGR, PLLI2SCFGR${p.f446 ? ', PLLSAICFGR, DCKCFGR, CKGATENR, DCKCFGR2;' : '; uint32_t RESERVED7;\n  __IO uint32_t DCKCFGR;'}
} RCC_TypeDef;
typedef struct { __IO uint32_t ACR, KEYR, OPTKEYR, SR, CR, OPTCR; } FLASH_TypeDef;
typedef struct { __IO uint32_t CR, CSR; } PWR_TypeDef;
typedef struct { __IO uint32_t SR, DR, BRR, CR1, CR2, CR3, GTPR; } USART_TypeDef;
typedef struct {
  __IO uint32_t CR1, CR2, SMCR, DIER, SR, EGR, CCMR1, CCMR2, CCER, CNT, PSC, ARR, RCR, CCR1, CCR2, CCR3, CCR4, BDTR, DCR, DMAR, OR;
} TIM_TypeDef;
typedef struct {
  __IO uint32_t SR, CR1, CR2, SMPR1, SMPR2, JOFR1, JOFR2, JOFR3, JOFR4, HTR, LTR, SQR1, SQR2, SQR3, JSQR, JDR1, JDR2, JDR3, JDR4, DR;
} ADC_TypeDef;
typedef struct { __IO uint32_t CSR, CCR, CDR; } ADC_Common_TypeDef;
typedef struct { __IO uint32_t CR1, CR2, SR, DR, CRCPR, RXCRCR, TXCRCR, I2SCFGR, I2SPR; } SPI_TypeDef;
typedef struct { __IO uint32_t CR1, CR2, OAR1, OAR2, DR, SR1, SR2, CCR, TRISE, FLTR; } I2C_TypeDef;
typedef struct { __IO uint32_t KR, PR, RLR, SR; } IWDG_TypeDef;

#define FLASH_BASE      0x08000000UL
#define SRAM1_BASE      0x20000000UL
#define PERIPH_BASE     0x40000000UL
#define APB1PERIPH_BASE PERIPH_BASE
#define APB2PERIPH_BASE (PERIPH_BASE + 0x00010000UL)
#define AHB1PERIPH_BASE (PERIPH_BASE + 0x00020000UL)

#define TIM2_BASE    (APB1PERIPH_BASE + 0x0000UL)
#define TIM3_BASE    (APB1PERIPH_BASE + 0x0400UL)
#define TIM4_BASE    (APB1PERIPH_BASE + 0x0800UL)
#define TIM5_BASE    (APB1PERIPH_BASE + 0x0C00UL)
#define IWDG_BASE    (APB1PERIPH_BASE + 0x3000UL)
#define SPI2_BASE    (APB1PERIPH_BASE + 0x3800UL)
#define SPI3_BASE    (APB1PERIPH_BASE + 0x3C00UL)
#define USART2_BASE  (APB1PERIPH_BASE + 0x4400UL)
#define I2C1_BASE    (APB1PERIPH_BASE + 0x5400UL)
#define I2C2_BASE    (APB1PERIPH_BASE + 0x5800UL)
#define I2C3_BASE    (APB1PERIPH_BASE + 0x5C00UL)
#define PWR_BASE     (APB1PERIPH_BASE + 0x7000UL)
#define TIM1_BASE    (APB2PERIPH_BASE + 0x0000UL)
#define USART1_BASE  (APB2PERIPH_BASE + 0x1000UL)
#define USART6_BASE  (APB2PERIPH_BASE + 0x1400UL)
#define ADC1_BASE    (APB2PERIPH_BASE + 0x2000UL)
#define ADC_BASE     (APB2PERIPH_BASE + 0x2300UL)
#define SPI1_BASE    (APB2PERIPH_BASE + 0x3000UL)
#define SPI4_BASE    (APB2PERIPH_BASE + 0x3400UL)
#define SYSCFG_BASE  (APB2PERIPH_BASE + 0x3800UL)
#define EXTI_BASE    (APB2PERIPH_BASE + 0x3C00UL)
#define TIM9_BASE    (APB2PERIPH_BASE + 0x4000UL)
#define TIM10_BASE   (APB2PERIPH_BASE + 0x4400UL)
#define TIM11_BASE   (APB2PERIPH_BASE + 0x4800UL)
${more.map(baseLine).join('')}#define GPIOA_BASE   (AHB1PERIPH_BASE + 0x0000UL)
#define GPIOB_BASE   (AHB1PERIPH_BASE + 0x0400UL)
#define GPIOC_BASE   (AHB1PERIPH_BASE + 0x0800UL)
#define GPIOD_BASE   (AHB1PERIPH_BASE + 0x0C00UL)
#define GPIOE_BASE   (AHB1PERIPH_BASE + 0x1000UL)
#define GPIOH_BASE   (AHB1PERIPH_BASE + 0x1C00UL)
#define RCC_BASE     (AHB1PERIPH_BASE + 0x3800UL)
#define FLASH_R_BASE (AHB1PERIPH_BASE + 0x3C00UL)

#define TIM2   ((TIM_TypeDef *) TIM2_BASE)
#define TIM3   ((TIM_TypeDef *) TIM3_BASE)
#define TIM4   ((TIM_TypeDef *) TIM4_BASE)
#define TIM5   ((TIM_TypeDef *) TIM5_BASE)
#define IWDG   ((IWDG_TypeDef *) IWDG_BASE)
#define SPI2   ((SPI_TypeDef *) SPI2_BASE)
#define SPI3   ((SPI_TypeDef *) SPI3_BASE)
#define USART2 ((USART_TypeDef *) USART2_BASE)
#define I2C1   ((I2C_TypeDef *) I2C1_BASE)
#define I2C2   ((I2C_TypeDef *) I2C2_BASE)
#define I2C3   ((I2C_TypeDef *) I2C3_BASE)
#define PWR    ((PWR_TypeDef *) PWR_BASE)
#define TIM1   ((TIM_TypeDef *) TIM1_BASE)
#define USART1 ((USART_TypeDef *) USART1_BASE)
#define USART6 ((USART_TypeDef *) USART6_BASE)
#define ADC1   ((ADC_TypeDef *) ADC1_BASE)
#define ADC    ((ADC_Common_TypeDef *) ADC_BASE)
#define SPI1   ((SPI_TypeDef *) SPI1_BASE)
#define SPI4   ((SPI_TypeDef *) SPI4_BASE)
#define SYSCFG ((SYSCFG_TypeDef *) SYSCFG_BASE)
#define EXTI   ((EXTI_TypeDef *) EXTI_BASE)
#define TIM9   ((TIM_TypeDef *) TIM9_BASE)
#define TIM10  ((TIM_TypeDef *) TIM10_BASE)
#define TIM11  ((TIM_TypeDef *) TIM11_BASE)
${more.map(defLine).join('')}#define GPIOA  ((GPIO_TypeDef *) GPIOA_BASE)
#define GPIOB  ((GPIO_TypeDef *) GPIOB_BASE)
#define GPIOC  ((GPIO_TypeDef *) GPIOC_BASE)
#define GPIOD  ((GPIO_TypeDef *) GPIOD_BASE)
#define GPIOE  ((GPIO_TypeDef *) GPIOE_BASE)
#define GPIOH  ((GPIO_TypeDef *) GPIOH_BASE)
#define RCC    ((RCC_TypeDef *) RCC_BASE)
#define FLASH  ((FLASH_TypeDef *) FLASH_R_BASE)

${bits([
  'RCC_CR_HSION', 0, 'RCC_CR_HSIRDY', 1, 'RCC_CR_HSEON', 16, 'RCC_CR_HSERDY', 17, 'RCC_CR_HSEBYP', 18, 'RCC_CR_PLLON', 24, 'RCC_CR_PLLRDY', 25,
  'RCC_PLLCFGR_PLLSRC', 22,
  'RCC_AHB1ENR_GPIOAEN', 0, 'RCC_AHB1ENR_GPIOBEN', 1, 'RCC_AHB1ENR_GPIOCEN', 2, 'RCC_AHB1ENR_GPIODEN', 3, 'RCC_AHB1ENR_GPIOEEN', 4,
  'RCC_AHB1ENR_GPIOHEN', 7, 'RCC_AHB1ENR_CRCEN', 12, 'RCC_AHB1ENR_DMA1EN', 21, 'RCC_AHB1ENR_DMA2EN', 22,
  'RCC_APB1ENR_TIM2EN', 0, 'RCC_APB1ENR_TIM3EN', 1, 'RCC_APB1ENR_TIM4EN', 2, 'RCC_APB1ENR_TIM5EN', 3, 'RCC_APB1ENR_WWDGEN', 11,
  'RCC_APB1ENR_SPI2EN', 14, 'RCC_APB1ENR_SPI3EN', 15, 'RCC_APB1ENR_USART2EN', 17, 'RCC_APB1ENR_I2C1EN', 21, 'RCC_APB1ENR_I2C2EN', 22,
  'RCC_APB1ENR_I2C3EN', 23, 'RCC_APB1ENR_PWREN', 28,
  'RCC_APB2ENR_TIM1EN', 0, 'RCC_APB2ENR_USART1EN', 4, 'RCC_APB2ENR_USART6EN', 5, 'RCC_APB2ENR_ADC1EN', 8, 'RCC_APB2ENR_SDIOEN', 11,
  'RCC_APB2ENR_SPI1EN', 12, 'RCC_APB2ENR_SPI4EN', 13, 'RCC_APB2ENR_SYSCFGEN', 14, 'RCC_APB2ENR_TIM9EN', 16, 'RCC_APB2ENR_TIM10EN', 17,
  'RCC_APB2ENR_TIM11EN', 18, ...(p.bits ?? []),
  'FLASH_ACR_PRFTEN', 8, 'FLASH_ACR_ICEN', 9, 'FLASH_ACR_DCEN', 10,
  'USART_SR_PE', 0, 'USART_SR_FE', 1, 'USART_SR_NE', 2, 'USART_SR_ORE', 3, 'USART_SR_IDLE', 4, 'USART_SR_RXNE', 5, 'USART_SR_TC', 6,
  'USART_SR_TXE', 7, 'USART_CR1_SBK', 0, 'USART_CR1_RWU', 1, 'USART_CR1_RE', 2, 'USART_CR1_TE', 3, 'USART_CR1_IDLEIE', 4,
  'USART_CR1_RXNEIE', 5, 'USART_CR1_TCIE', 6, 'USART_CR1_TXEIE', 7, 'USART_CR1_PEIE', 8, 'USART_CR1_PS', 9, 'USART_CR1_PCE', 10,
  'USART_CR1_M', 12, 'USART_CR1_UE', 13, 'USART_CR1_OVER8', 15,
  'TIM_CR1_CEN', 0, 'TIM_CR1_UDIS', 1, 'TIM_CR1_URS', 2, 'TIM_CR1_OPM', 3, 'TIM_CR1_DIR', 4, 'TIM_CR1_ARPE', 7,
  'TIM_DIER_UIE', 0, 'TIM_DIER_CC1IE', 1, 'TIM_DIER_CC2IE', 2, 'TIM_DIER_CC3IE', 3, 'TIM_DIER_CC4IE', 4,
  'TIM_SR_UIF', 0, 'TIM_SR_CC1IF', 1, 'TIM_SR_CC2IF', 2, 'TIM_SR_CC3IF', 3, 'TIM_SR_CC4IF', 4, 'TIM_EGR_UG', 0,
  'TIM_CCMR1_OC1PE', 3, 'TIM_CCMR1_OC2PE', 11, 'TIM_CCMR2_OC3PE', 3, 'TIM_CCMR2_OC4PE', 11,
  'TIM_CCER_CC1E', 0, 'TIM_CCER_CC1P', 1, 'TIM_CCER_CC2E', 4, 'TIM_CCER_CC2P', 5, 'TIM_CCER_CC3E', 8, 'TIM_CCER_CC3P', 9,
  'TIM_CCER_CC4E', 12, 'TIM_CCER_CC4P', 13, 'TIM_BDTR_MOE', 15,
  'ADC_SR_AWD', 0, 'ADC_SR_EOC', 1, 'ADC_SR_STRT', 4, 'ADC_SR_OVR', 5, 'ADC_CR2_ADON', 0, 'ADC_CR2_CONT', 1, 'ADC_CR2_EOCS', 10,
  'ADC_CR2_ALIGN', 11, 'ADC_CR2_SWSTART', 30,
])}
#define RCC_PLLCFGR_PLLM     (0x3FUL << 0)
#define RCC_PLLCFGR_PLLN     (0x1FFUL << 6)
#define RCC_PLLCFGR_PLLP     (3UL << 16)
#define RCC_PLLCFGR_PLLQ     (15UL << 24)
#define RCC_CFGR_SW          (3UL << 0)
#define RCC_CFGR_SW_HSI      (0UL << 0)
#define RCC_CFGR_SW_HSE      (1UL << 0)
#define RCC_CFGR_SW_PLL      (2UL << 0)
#define RCC_CFGR_SWS         (3UL << 2)
#define RCC_CFGR_SWS_PLL     (2UL << 2)
#define RCC_CFGR_HPRE        (15UL << 4)
#define RCC_CFGR_PPRE1       (7UL << 10)
#define RCC_CFGR_PPRE1_DIV2  (4UL << 10)
#define RCC_CFGR_PPRE2       (7UL << 13)
#define FLASH_ACR_LATENCY    (15UL << 0)
#define FLASH_ACR_LATENCY_2WS (2UL << 0)
${(p.text ?? []).map((l) => `${l}\n`).join('')}#define USART_CR2_STOP       (3UL << 12)
#define TIM_CCMR1_OC1M       (7UL << 4)
#define TIM_CCMR1_OC2M       (7UL << 12)
#define TIM_CCMR2_OC3M       (7UL << 4)
#define TIM_CCMR2_OC4M       (7UL << 12)
#define TIM_CCMR1_OC1M_PWM1  (6UL << 4)
#define TIM_CCMR1_OC2M_PWM1  (6UL << 12)
#define TIM_CCMR2_OC3M_PWM1  (6UL << 4)
#define TIM_CCMR2_OC4M_PWM1  (6UL << 12)
#define SPI_CR1_BR           (7UL << 3)
${bits(SPI_BITS)}
#define I2C_CR2_FREQ         (0x3FUL << 0)
#define I2C_CCR_CCR          (0xFFFUL << 0)
${bits(I2C_BITS)}
${bits(GPIO_BITS, { raw: true })}

#endif
`;
}

/** The STM32F401RE's. */
export const STM32F4_H = stm32F4Header('stm32f401re');
