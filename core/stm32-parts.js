// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The STM32 parts a program is compiled for (#6647, phase 2): each one's family (its header), core, compiler target
// and options, memories (silinx-cortexm's PARTS: the flash and SRAM the emulator has) and interrupt vectors, their
// names as the data sheets' vector tables and CMSIS name them (TIM2 → TIM2_IRQn, TIM2_IRQHandler; null a reserved
// position). Isomorphic ES module, no DOM.
import { PARTS as MEMORIES } from '../packages/silinx-cortexm/src/mcu.js';

/** The STM32F103's (medium density, RM0008's table 63): 43 positions. */
export const IRQ_F1 = [
  'WWDG', 'PVD', 'TAMPER', 'RTC', 'FLASH', 'RCC', 'EXTI0', 'EXTI1', 'EXTI2', 'EXTI3', 'EXTI4',
  'DMA1_Channel1', 'DMA1_Channel2', 'DMA1_Channel3', 'DMA1_Channel4', 'DMA1_Channel5', 'DMA1_Channel6', 'DMA1_Channel7',
  'ADC1_2', 'USB_HP_CAN1_TX', 'USB_LP_CAN1_RX0', 'CAN1_RX1', 'CAN1_SCE', 'EXTI9_5', 'TIM1_BRK', 'TIM1_UP', 'TIM1_TRG_COM',
  'TIM1_CC', 'TIM2', 'TIM3', 'TIM4', 'I2C1_EV', 'I2C1_ER', 'I2C2_EV', 'I2C2_ER', 'SPI1', 'SPI2', 'USART1', 'USART2', 'USART3',
  'EXTI15_10', 'RTC_Alarm', 'USBWakeUp',
];

/** The STM32F401's (RM0368's table 38): 85 positions, the reserved ones null. */
export const IRQ_F4 = [
  'WWDG', 'PVD', 'TAMP_STAMP', 'RTC_WKUP', 'FLASH', 'RCC', 'EXTI0', 'EXTI1', 'EXTI2', 'EXTI3', 'EXTI4',
  'DMA1_Stream0', 'DMA1_Stream1', 'DMA1_Stream2', 'DMA1_Stream3', 'DMA1_Stream4', 'DMA1_Stream5', 'DMA1_Stream6', 'ADC',
  null, null, null, null, 'EXTI9_5', 'TIM1_BRK_TIM9', 'TIM1_UP_TIM10', 'TIM1_TRG_COM_TIM11', 'TIM1_CC', 'TIM2', 'TIM3', 'TIM4',
  'I2C1_EV', 'I2C1_ER', 'I2C2_EV', 'I2C2_ER', 'SPI1', 'SPI2', 'USART1', 'USART2', null, 'EXTI15_10', 'RTC_Alarm', 'OTG_FS_WKUP',
  null, null, null, null, 'DMA1_Stream7', null, 'SDIO', 'TIM5', 'SPI3', null, null, null, null,
  'DMA2_Stream0', 'DMA2_Stream1', 'DMA2_Stream2', 'DMA2_Stream3', 'DMA2_Stream4', null, null, null, null, null, null, 'OTG_FS',
  'DMA2_Stream5', 'DMA2_Stream6', 'DMA2_Stream7', 'USART6', 'I2C3_EV', 'I2C3_ER', null, null, null, null, null, null, null, 'FPU',
  null, null, 'SPI4',
];

/** The STM32F411's (RM0383's table 37): the STM32F401's and SPI5's, 86 positions. */
const IRQ_F411 = [...IRQ_F4, 'SPI5'];

/** The STM32F446's (RM0390's table 38): 97 positions, the reserved ones null. */
const IRQ_F446 = [
  'WWDG', 'PVD', 'TAMP_STAMP', 'RTC_WKUP', 'FLASH', 'RCC', 'EXTI0', 'EXTI1', 'EXTI2', 'EXTI3', 'EXTI4',
  'DMA1_Stream0', 'DMA1_Stream1', 'DMA1_Stream2', 'DMA1_Stream3', 'DMA1_Stream4', 'DMA1_Stream5', 'DMA1_Stream6', 'ADC',
  'CAN1_TX', 'CAN1_RX0', 'CAN1_RX1', 'CAN1_SCE', 'EXTI9_5', 'TIM1_BRK_TIM9', 'TIM1_UP_TIM10', 'TIM1_TRG_COM_TIM11', 'TIM1_CC', 'TIM2', 'TIM3', 'TIM4',
  'I2C1_EV', 'I2C1_ER', 'I2C2_EV', 'I2C2_ER', 'SPI1', 'SPI2', 'USART1', 'USART2', 'USART3', 'EXTI15_10', 'RTC_Alarm', 'OTG_FS_WKUP',
  'TIM8_BRK_TIM12', 'TIM8_UP_TIM13', 'TIM8_TRG_COM_TIM14', 'TIM8_CC', 'DMA1_Stream7', 'FMC', 'SDIO', 'TIM5', 'SPI3', 'UART4', 'UART5', 'TIM6_DAC', 'TIM7',
  'DMA2_Stream0', 'DMA2_Stream1', 'DMA2_Stream2', 'DMA2_Stream3', 'DMA2_Stream4', null, null, 'CAN2_TX', 'CAN2_RX0', 'CAN2_RX1', 'CAN2_SCE', 'OTG_FS',
  'DMA2_Stream5', 'DMA2_Stream6', 'DMA2_Stream7', 'USART6', 'I2C3_EV', 'I2C3_ER', 'OTG_HS_EP1_OUT', 'OTG_HS_EP1_IN', 'OTG_HS_WKUP', 'OTG_HS', 'DCMI', null, null, 'FPU',
  null, null, 'SPI4', null, null, 'SAI1', null, null, null, 'SAI2', 'QUADSPI', 'CEC', 'SPDIF_RX', 'FMPI2C1_EV', 'FMPI2C1_ER',
];

/** The parts: { name, family ('f1' | 'f4'), core, target (clang's), cflags (the core's for gcc and clang), hz (the
 *  core's clock at reset: the internal oscillator's), flash, sram, irqs }. */
export const STM32_PARTS = {
  stm32f103c8: {
    name: 'STM32F103C8', family: 'f1', core: 'cortex-m3', target: 'thumbv7m-none-eabi',
    cflags: ['-mcpu=cortex-m3', '-mthumb', '-mfloat-abi=soft'], hz: 8000000, irqs: IRQ_F1,
  },
  stm32f401re: {
    name: 'STM32F401RE', family: 'f4', core: 'cortex-m4', target: 'thumbv7em-none-eabi',
    cflags: ['-mcpu=cortex-m4', '-mthumb', '-mfloat-abi=soft'], hz: 16000000, irqs: IRQ_F4,
  },
  stm32f411ce: {
    name: 'STM32F411CE', family: 'f4', core: 'cortex-m4', target: 'thumbv7em-none-eabi',
    cflags: ['-mcpu=cortex-m4', '-mthumb', '-mfloat-abi=soft'], hz: 16000000, irqs: IRQ_F411, issue: 10122,
  },
  stm32f446re: {
    name: 'STM32F446RE', family: 'f4', core: 'cortex-m4', target: 'thumbv7em-none-eabi',
    cflags: ['-mcpu=cortex-m4', '-mthumb', '-mfloat-abi=soft'], hz: 16000000, irqs: IRQ_F446, issue: 10122,
  },
};
for (const [id, p] of Object.entries(STM32_PARTS)) Object.assign(p, { flash: MEMORIES[id].flash, sram: MEMORIES[id].sram });

/** A part by its id, or null. */
export const stm32Part = (id) => STM32_PARTS[String(id || '').toLowerCase()] ?? null;
