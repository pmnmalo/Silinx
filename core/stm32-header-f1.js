// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The STM32F1 programs' header (#6647, phase 2): the Blue Pill's STM32F103C8, Silinx's own, written from ST's reference
// manual RM0008 (its memory map, 3.3; each peripheral's register map) and the data sheet's interrupt vectors, with the
// names CMSIS uses (GPIOC->ODR, RCC->APB2ENR, RCC_APB2ENR_IOPCEN, TIM2_IRQn…) so that a course's register-level code
// reads the same. A C text, the build's silinx/stm32f1.h (and silinx/stm32.h of an F1 part).
import { IRQ_F1 } from './stm32-parts.js';
import { bits, enumIrqs, SPI_BITS, I2C_BITS } from './stm32-header-lib.js';

const GPIO_BITS = [
  ...Array.from({ length: 8 }, (_, n) => [`GPIO_CRL_MODE${n}`, `(3UL << ${4 * n})`, `GPIO_CRL_MODE${n}_0`, `(1UL << ${4 * n})`,
    `GPIO_CRL_MODE${n}_1`, `(2UL << ${4 * n})`, `GPIO_CRL_CNF${n}`, `(3UL << ${4 * n + 2})`, `GPIO_CRL_CNF${n}_0`, `(1UL << ${4 * n + 2})`,
    `GPIO_CRL_CNF${n}_1`, `(2UL << ${4 * n + 2})`]),
  ...Array.from({ length: 8 }, (_, k) => { const n = k + 8; return [`GPIO_CRH_MODE${n}`, `(3UL << ${4 * k})`, `GPIO_CRH_MODE${n}_0`, `(1UL << ${4 * k})`,
    `GPIO_CRH_MODE${n}_1`, `(2UL << ${4 * k})`, `GPIO_CRH_CNF${n}`, `(3UL << ${4 * k + 2})`, `GPIO_CRH_CNF${n}_0`, `(1UL << ${4 * k + 2})`,
    `GPIO_CRH_CNF${n}_1`, `(2UL << ${4 * k + 2})`]; }),
  ...Array.from({ length: 16 }, (_, n) => [`GPIO_IDR_IDR${n}`, `(1UL << ${n})`, `GPIO_ODR_ODR${n}`, `(1UL << ${n})`,
    `GPIO_BSRR_BS${n}`, `(1UL << ${n})`, `GPIO_BSRR_BR${n}`, `(1UL << ${n + 16})`, `GPIO_BRR_BR${n}`, `(1UL << ${n})`,
    `EXTI_IMR_MR${n}`, `(1UL << ${n})`, `EXTI_RTSR_TR${n}`, `(1UL << ${n})`, `EXTI_FTSR_TR${n}`, `(1UL << ${n})`, `EXTI_PR_PR${n}`, `(1UL << ${n})`]),
].flat();

export const STM32F1_H = String.raw`/* Silinx's header of the STM32F1 (#6647): the STM32F103's peripherals as RM0008 maps them, with CMSIS's names.
 * Copyright 2026 Pedro Maló, AGPL-3.0-only (Silinx's own). */
#ifndef SILINX_STM32F1_H
#define SILINX_STM32F1_H
#define STM32F1
#define STM32F103xB
#define __NVIC_PRIO_BITS 4U

typedef enum {
${enumIrqs(IRQ_F1)}
} IRQn_Type;

#include "cortex_m.h"

typedef struct { __IO uint32_t CRL, CRH, IDR, ODR, BSRR, BRR, LCKR; } GPIO_TypeDef;
typedef struct { __IO uint32_t EVCR, MAPR, EXTICR[4]; uint32_t RESERVED0; __IO uint32_t MAPR2; } AFIO_TypeDef;
typedef struct { __IO uint32_t IMR, EMR, RTSR, FTSR, SWIER, PR; } EXTI_TypeDef;
typedef struct { __IO uint32_t CR, CFGR, CIR, APB2RSTR, APB1RSTR, AHBENR, APB2ENR, APB1ENR, BDCR, CSR; } RCC_TypeDef;
typedef struct { __IO uint32_t ACR, KEYR, OPTKEYR, SR, CR, AR; uint32_t RESERVED; __IO uint32_t OBR, WRPR; } FLASH_TypeDef;
typedef struct { __IO uint32_t SR, DR, BRR, CR1, CR2, CR3, GTPR; } USART_TypeDef;
typedef struct {
  __IO uint32_t CR1, CR2, SMCR, DIER, SR, EGR, CCMR1, CCMR2, CCER, CNT, PSC, ARR, RCR, CCR1, CCR2, CCR3, CCR4, BDTR, DCR, DMAR;
} TIM_TypeDef;
typedef struct {
  __IO uint32_t SR, CR1, CR2, SMPR1, SMPR2, JOFR1, JOFR2, JOFR3, JOFR4, HTR, LTR, SQR1, SQR2, SQR3, JSQR, JDR1, JDR2, JDR3, JDR4, DR;
} ADC_TypeDef;
typedef struct { __IO uint32_t CR1, CR2, SR, DR, CRCPR, RXCRCR, TXCRCR, I2SCFGR, I2SPR; } SPI_TypeDef;
typedef struct { __IO uint32_t CR1, CR2, OAR1, OAR2, DR, SR1, SR2, CCR, TRISE; } I2C_TypeDef;
typedef struct { __IO uint32_t KR, PR, RLR, SR; } IWDG_TypeDef;

#define FLASH_BASE      0x08000000UL
#define SRAM_BASE       0x20000000UL
#define PERIPH_BASE     0x40000000UL
#define APB1PERIPH_BASE PERIPH_BASE
#define APB2PERIPH_BASE (PERIPH_BASE + 0x10000UL)
#define AHBPERIPH_BASE  (PERIPH_BASE + 0x20000UL)

#define TIM2_BASE    (APB1PERIPH_BASE + 0x0000UL)
#define TIM3_BASE    (APB1PERIPH_BASE + 0x0400UL)
#define TIM4_BASE    (APB1PERIPH_BASE + 0x0800UL)
#define IWDG_BASE    (APB1PERIPH_BASE + 0x3000UL)
#define SPI2_BASE    (APB1PERIPH_BASE + 0x3800UL)
#define USART2_BASE  (APB1PERIPH_BASE + 0x4400UL)
#define USART3_BASE  (APB1PERIPH_BASE + 0x4800UL)
#define I2C1_BASE    (APB1PERIPH_BASE + 0x5400UL)
#define I2C2_BASE    (APB1PERIPH_BASE + 0x5800UL)
#define AFIO_BASE    (APB2PERIPH_BASE + 0x0000UL)
#define EXTI_BASE    (APB2PERIPH_BASE + 0x0400UL)
#define GPIOA_BASE   (APB2PERIPH_BASE + 0x0800UL)
#define GPIOB_BASE   (APB2PERIPH_BASE + 0x0C00UL)
#define GPIOC_BASE   (APB2PERIPH_BASE + 0x1000UL)
#define GPIOD_BASE   (APB2PERIPH_BASE + 0x1400UL)
#define GPIOE_BASE   (APB2PERIPH_BASE + 0x1800UL)
#define ADC1_BASE    (APB2PERIPH_BASE + 0x2400UL)
#define ADC2_BASE    (APB2PERIPH_BASE + 0x2800UL)
#define TIM1_BASE    (APB2PERIPH_BASE + 0x2C00UL)
#define SPI1_BASE    (APB2PERIPH_BASE + 0x3000UL)
#define USART1_BASE  (APB2PERIPH_BASE + 0x3800UL)
#define RCC_BASE     (AHBPERIPH_BASE + 0x1000UL)
#define FLASH_R_BASE (AHBPERIPH_BASE + 0x2000UL)

#define TIM2   ((TIM_TypeDef *) TIM2_BASE)
#define TIM3   ((TIM_TypeDef *) TIM3_BASE)
#define TIM4   ((TIM_TypeDef *) TIM4_BASE)
#define IWDG   ((IWDG_TypeDef *) IWDG_BASE)
#define SPI2   ((SPI_TypeDef *) SPI2_BASE)
#define USART2 ((USART_TypeDef *) USART2_BASE)
#define USART3 ((USART_TypeDef *) USART3_BASE)
#define I2C1   ((I2C_TypeDef *) I2C1_BASE)
#define I2C2   ((I2C_TypeDef *) I2C2_BASE)
#define AFIO   ((AFIO_TypeDef *) AFIO_BASE)
#define EXTI   ((EXTI_TypeDef *) EXTI_BASE)
#define GPIOA  ((GPIO_TypeDef *) GPIOA_BASE)
#define GPIOB  ((GPIO_TypeDef *) GPIOB_BASE)
#define GPIOC  ((GPIO_TypeDef *) GPIOC_BASE)
#define GPIOD  ((GPIO_TypeDef *) GPIOD_BASE)
#define GPIOE  ((GPIO_TypeDef *) GPIOE_BASE)
#define ADC1   ((ADC_TypeDef *) ADC1_BASE)
#define ADC2   ((ADC_TypeDef *) ADC2_BASE)
#define TIM1   ((TIM_TypeDef *) TIM1_BASE)
#define SPI1   ((SPI_TypeDef *) SPI1_BASE)
#define USART1 ((USART_TypeDef *) USART1_BASE)
#define RCC    ((RCC_TypeDef *) RCC_BASE)
#define FLASH  ((FLASH_TypeDef *) FLASH_R_BASE)

${bits([
  'RCC_CR_HSION', 0, 'RCC_CR_HSIRDY', 1, 'RCC_CR_HSEON', 16, 'RCC_CR_HSERDY', 17, 'RCC_CR_HSEBYP', 18, 'RCC_CR_PLLON', 24, 'RCC_CR_PLLRDY', 25,
  'RCC_CFGR_PLLSRC', 16, 'RCC_CFGR_PLLXTPRE', 17,
  'RCC_APB2ENR_AFIOEN', 0, 'RCC_APB2ENR_IOPAEN', 2, 'RCC_APB2ENR_IOPBEN', 3, 'RCC_APB2ENR_IOPCEN', 4, 'RCC_APB2ENR_IOPDEN', 5,
  'RCC_APB2ENR_IOPEEN', 6, 'RCC_APB2ENR_ADC1EN', 9, 'RCC_APB2ENR_ADC2EN', 10, 'RCC_APB2ENR_TIM1EN', 11, 'RCC_APB2ENR_SPI1EN', 12,
  'RCC_APB2ENR_USART1EN', 14,
  'RCC_APB1ENR_TIM2EN', 0, 'RCC_APB1ENR_TIM3EN', 1, 'RCC_APB1ENR_TIM4EN', 2, 'RCC_APB1ENR_WWDGEN', 11, 'RCC_APB1ENR_SPI2EN', 14,
  'RCC_APB1ENR_USART2EN', 17, 'RCC_APB1ENR_USART3EN', 18, 'RCC_APB1ENR_I2C1EN', 21, 'RCC_APB1ENR_I2C2EN', 22, 'RCC_APB1ENR_USBEN', 23,
  'RCC_APB1ENR_CAN1EN', 25, 'RCC_APB1ENR_BKPEN', 27, 'RCC_APB1ENR_PWREN', 28,
  'RCC_AHBENR_DMA1EN', 0, 'RCC_AHBENR_SRAMEN', 2, 'RCC_AHBENR_FLITFEN', 4, 'RCC_AHBENR_CRCEN', 6,
  'FLASH_ACR_PRFTBE', 4, 'FLASH_ACR_PRFTBS', 5,
  'USART_SR_PE', 0, 'USART_SR_FE', 1, 'USART_SR_NE', 2, 'USART_SR_ORE', 3, 'USART_SR_IDLE', 4, 'USART_SR_RXNE', 5, 'USART_SR_TC', 6,
  'USART_SR_TXE', 7, 'USART_CR1_SBK', 0, 'USART_CR1_RWU', 1, 'USART_CR1_RE', 2, 'USART_CR1_TE', 3, 'USART_CR1_IDLEIE', 4,
  'USART_CR1_RXNEIE', 5, 'USART_CR1_TCIE', 6, 'USART_CR1_TXEIE', 7, 'USART_CR1_PEIE', 8, 'USART_CR1_PS', 9, 'USART_CR1_PCE', 10,
  'USART_CR1_M', 12, 'USART_CR1_UE', 13,
  'TIM_CR1_CEN', 0, 'TIM_CR1_UDIS', 1, 'TIM_CR1_URS', 2, 'TIM_CR1_OPM', 3, 'TIM_CR1_DIR', 4, 'TIM_CR1_ARPE', 7,
  'TIM_DIER_UIE', 0, 'TIM_DIER_CC1IE', 1, 'TIM_DIER_CC2IE', 2, 'TIM_DIER_CC3IE', 3, 'TIM_DIER_CC4IE', 4,
  'TIM_SR_UIF', 0, 'TIM_SR_CC1IF', 1, 'TIM_SR_CC2IF', 2, 'TIM_SR_CC3IF', 3, 'TIM_SR_CC4IF', 4, 'TIM_EGR_UG', 0,
  'TIM_CCMR1_OC1PE', 3, 'TIM_CCMR1_OC2PE', 11, 'TIM_CCMR2_OC3PE', 3, 'TIM_CCMR2_OC4PE', 11,
  'TIM_CCER_CC1E', 0, 'TIM_CCER_CC1P', 1, 'TIM_CCER_CC2E', 4, 'TIM_CCER_CC2P', 5, 'TIM_CCER_CC3E', 8, 'TIM_CCER_CC3P', 9,
  'TIM_CCER_CC4E', 12, 'TIM_CCER_CC4P', 13, 'TIM_BDTR_MOE', 15,
  'ADC_SR_AWD', 0, 'ADC_SR_EOC', 1, 'ADC_CR2_ADON', 0, 'ADC_CR2_CONT', 1, 'ADC_CR2_CAL', 2, 'ADC_CR2_RSTCAL', 3, 'ADC_CR2_ALIGN', 11,
  'ADC_CR2_EXTTRIG', 20, 'ADC_CR2_SWSTART', 22,
])}
#define RCC_CFGR_SW          (3UL << 0)
#define RCC_CFGR_SW_HSI      (0UL << 0)
#define RCC_CFGR_SW_HSE      (1UL << 0)
#define RCC_CFGR_SW_PLL      (2UL << 0)
#define RCC_CFGR_SWS         (3UL << 2)
#define RCC_CFGR_SWS_PLL     (2UL << 2)
#define RCC_CFGR_HPRE        (15UL << 4)
#define RCC_CFGR_PPRE1       (7UL << 8)
#define RCC_CFGR_PPRE1_DIV2  (4UL << 8)
#define RCC_CFGR_PPRE2       (7UL << 11)
#define RCC_CFGR_ADCPRE      (3UL << 14)
#define RCC_CFGR_ADCPRE_DIV6 (2UL << 14)
#define RCC_CFGR_PLLMULL     (15UL << 18)
#define RCC_CFGR_PLLMULL9    (7UL << 18)
#define FLASH_ACR_LATENCY    (7UL << 0)
#define FLASH_ACR_LATENCY_2  (2UL << 0)
#define USART_CR2_STOP       (3UL << 12)
#define TIM_CCMR1_OC1M       (7UL << 4)
#define TIM_CCMR1_OC2M       (7UL << 12)
#define TIM_CCMR2_OC3M       (7UL << 4)
#define TIM_CCMR2_OC4M       (7UL << 12)
#define TIM_CCMR1_OC1M_PWM1  (6UL << 4)
#define TIM_CCMR1_OC2M_PWM1  (6UL << 12)
#define TIM_CCMR2_OC3M_PWM1  (6UL << 4)
#define TIM_CCMR2_OC4M_PWM1  (6UL << 12)
#define AFIO_MAPR_SWJ_CFG_JTAGDISABLE (2UL << 24)
#define AFIO_MAPR_SPI1_REMAP (1UL << 0)
#define AFIO_MAPR_I2C1_REMAP (1UL << 1)
#define SPI_CR1_BR           (7UL << 3)
${bits(SPI_BITS)}
#define I2C_CR2_FREQ         (0x3FUL << 0)
#define I2C_CCR_CCR          (0xFFFUL << 0)
${bits(I2C_BITS)}
${bits(GPIO_BITS, { raw: true })}

#endif
`;
