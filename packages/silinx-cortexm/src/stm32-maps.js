// silinx-cortexm - the STM32 parts' peripherals as their reference manuals map them (#6647, phase 3): each one's base
// address, its clock's enable bit in the RCC, its interrupt, and the pins its alternate functions take. RM0008 for the
// STM32F103 (the Blue Pill's STM32F103C8: its memory map, 3.3; the pins' default alternate functions, its data sheet's
// table 5), RM0368 for the STM32F401 (the Nucleo-F401RE's STM32F401RE: its memory map, 2.3; the alternate functions,
// its data sheet's table 9), RM0383 for the STM32F411 (the Black Pill's STM32F411CE: the F401's map and SPI5, 2.3; its
// data sheet DS10314's table 9: the F401's functions of the peripherals here, and USART1 on PA15 and PB3), RM0390 for the STM32F446
// (the Nucleo-F446RE's STM32F446RE: its memory map, 2.2; its data sheet DS10693's table 11).

// the peripherals: [name, base, RCC register, enable bit, IRQ (or null), kind]
const F1 = [
  ['TIM2', 0x40000000, 'APB1ENR', 0, 28, 'tim'], ['TIM3', 0x40000400, 'APB1ENR', 1, 29, 'tim'], ['TIM4', 0x40000800, 'APB1ENR', 2, 30, 'tim'],
  ['USART2', 0x40004400, 'APB1ENR', 17, 38, 'usart'], ['USART3', 0x40004800, 'APB1ENR', 18, 39, 'usart'],
  ['I2C1', 0x40005400, 'APB1ENR', 21, 31, 'i2c'], ['PWR', 0x40007000, 'APB1ENR', 28, null, 'pwr'],
  ['AFIO', 0x40010000, 'APB2ENR', 0, null, 'afio'], ['EXTI', 0x40010400, null, 0, null, 'exti'],
  ['GPIOA', 0x40010800, 'APB2ENR', 2, null, 'gpio'], ['GPIOB', 0x40010c00, 'APB2ENR', 3, null, 'gpio'],
  ['GPIOC', 0x40011000, 'APB2ENR', 4, null, 'gpio'], ['GPIOD', 0x40011400, 'APB2ENR', 5, null, 'gpio'],
  ['ADC1', 0x40012400, 'APB2ENR', 9, 18, 'adc'], ['TIM1', 0x40012c00, 'APB2ENR', 11, 25, 'tim'],
  ['SPI1', 0x40013000, 'APB2ENR', 12, 35, 'spi'], ['USART1', 0x40013800, 'APB2ENR', 14, 37, 'usart'],
];
const F4 = [
  ['TIM2', 0x40000000, 'APB1ENR', 0, 28, 'tim'], ['TIM3', 0x40000400, 'APB1ENR', 1, 29, 'tim'], ['TIM4', 0x40000800, 'APB1ENR', 2, 30, 'tim'],
  ['TIM5', 0x40000c00, 'APB1ENR', 3, 50, 'tim'], ['USART2', 0x40004400, 'APB1ENR', 17, 38, 'usart'],
  ['I2C1', 0x40005400, 'APB1ENR', 21, 31, 'i2c'], ['PWR', 0x40007000, 'APB1ENR', 28, null, 'pwr'],
  ['TIM1', 0x40010000, 'APB2ENR', 0, 25, 'tim'], ['USART1', 0x40011000, 'APB2ENR', 4, 37, 'usart'],
  ['USART6', 0x40011400, 'APB2ENR', 5, 71, 'usart'], ['ADC1', 0x40012000, 'APB2ENR', 8, 18, 'adc'],
  ['SPI1', 0x40013000, 'APB2ENR', 12, 35, 'spi'],
  ['SYSCFG', 0x40013800, 'APB2ENR', 14, null, 'syscfg'], ['EXTI', 0x40013c00, null, 0, null, 'exti'],
  ['TIM9', 0x40014000, 'APB2ENR', 16, 24, 'tim'], ['TIM10', 0x40014400, 'APB2ENR', 17, 25, 'tim'], ['TIM11', 0x40014800, 'APB2ENR', 18, 26, 'tim'],
  ['GPIOA', 0x40020000, 'AHB1ENR', 0, null, 'gpio'], ['GPIOB', 0x40020400, 'AHB1ENR', 1, null, 'gpio'],
  ['GPIOC', 0x40020800, 'AHB1ENR', 2, null, 'gpio'], ['GPIOD', 0x40020c00, 'AHB1ENR', 3, null, 'gpio'],
  ['GPIOH', 0x40021c00, 'AHB1ENR', 7, null, 'gpio'],
];

// the peripherals that are there but not modelled: their registers read 0 and ignore writes, said once
const F1_OTHER = [['RTC', 0x40002800], ['WWDG', 0x40002c00], ['IWDG', 0x40003000], ['SPI2', 0x40003800],
  ['I2C2', 0x40005800], ['USB', 0x40005c00], ['CAN', 0x40006400], ['BKP', 0x40006c00], ['ADC2', 0x40012800],
  ['DMA1', 0x40020000], ['CRC', 0x40023000]];
const F4_OTHER = [['RTC', 0x40002800], ['WWDG', 0x40002c00], ['IWDG', 0x40003000], ['SPI2', 0x40003800], ['SPI3', 0x40003c00],
  ['I2C2', 0x40005800], ['I2C3', 0x40005c00], ['SDIO', 0x40012c00],
  ['SPI4', 0x40013400], ['CRC', 0x40023000], ['DMA1', 0x40026000], ['DMA2', 0x40026400], ['OTG_FS', 0x50000000]];

// what a part has besides the F401's: the STM32F411's SPI5, not modelled, and USART1's other pins; the STM32F446's timers and
// UARTs, its peripherals not modelled, its other pins (TIM2's on PB2, PB8 and PB9), USART6 not on PA11 and PA12 (`af`'s null)
const F4_OWN = {
  stm32f411ce: { other: [['SPI5', 0x40015000]], af: { PA15: { 7: ['USART1', 'TX'] }, PB3: { 7: ['USART1', 'RX'] } } },
  stm32f446re: {
    peripherals: [
      ['TIM12', 0x40001800, 'APB1ENR', 6, 43, 'tim'], ['TIM13', 0x40001c00, 'APB1ENR', 7, 44, 'tim'], ['TIM14', 0x40002000, 'APB1ENR', 8, 45, 'tim'],
      ['USART3', 0x40004800, 'APB1ENR', 18, 39, 'usart'], ['UART4', 0x40004c00, 'APB1ENR', 19, 52, 'usart'], ['UART5', 0x40005000, 'APB1ENR', 20, 53, 'usart'],
      ['TIM8', 0x40010400, 'APB2ENR', 1, 44, 'tim'],
    ],
    other: [['TIM6', 0x40001000], ['TIM7', 0x40001400], ['SPDIFRX', 0x40004000], ['FMPI2C1', 0x40006000], ['CAN1', 0x40006400], ['CAN2', 0x40006800],
      ['CEC', 0x40006c00], ['DAC', 0x40007400], ['SAI1', 0x40015800], ['SAI2', 0x40015c00], ['OTG_HS', 0x40040000], ['DCMI', 0x50050000],
      ['FMC', 0xa0000000], ['QUADSPI', 0xa0001000]],
    adcsLeft: ['ADC2', 'ADC3'],   // (in ADC1's block, stm32-adc.js)
    af: {
      PA0: { 8: ['UART4', 'TX'] }, PA1: { 8: ['UART4', 'RX'] }, PA6: { 9: ['TIM13', 'CH1'] }, PA7: { 9: ['TIM14', 'CH1'] },
      PA11: { 8: null }, PA12: { 8: null },
      PB2: { 1: ['TIM2', 'CH4'] }, PB8: { 1: ['TIM2', 'CH1'] }, PB9: { 1: ['TIM2', 'CH2'] }, PB10: { 7: ['USART3', 'TX'] },
      PB14: { 9: ['TIM12', 'CH1'] }, PB15: { 9: ['TIM12', 'CH2'] }, PC5: { 7: ['USART3', 'RX'] },
      PC6: { 3: ['TIM8', 'CH1'] }, PC7: { 3: ['TIM8', 'CH2'] }, PC8: { 3: ['TIM8', 'CH3'] }, PC9: { 3: ['TIM8', 'CH4'] },
      PC10: { 7: ['USART3', 'TX'], 8: ['UART4', 'TX'] }, PC11: { 7: ['USART3', 'RX'], 8: ['UART4', 'RX'] },
      PC12: { 8: ['UART5', 'TX'] }, PD2: { 8: ['UART5', 'RX'] },
    },
  },
};
// (the F4's functions by pin, with the part's own over them)
const f4Pins = (own) => Object.fromEntries([...new Set([...Object.keys(F4_AF), ...Object.keys(own)])]
  .map((pin) => [pin, Object.fromEntries(Object.entries({ ...F4_AF[pin], ...own[pin] }).filter(([, fn]) => fn))]));

/** The timers: their channels, counter width, whether they are advanced (TIM1, TIM8: their outputs need BDTR.MOE) and then their
 *  capture/compare interrupt, apart from the update's. */
const TIMERS = {
  TIM1: { channels: 4, bits: 16, advanced: true, ccIrq: 27 }, TIM2: { channels: 4, bits: 16 }, TIM3: { channels: 4, bits: 16 },
  TIM4: { channels: 4, bits: 16 }, TIM5: { channels: 4, bits: 32 }, TIM9: { channels: 2, bits: 16 }, TIM10: { channels: 1, bits: 16 },
  TIM11: { channels: 1, bits: 16 }, TIM8: { channels: 4, bits: 16, advanced: true, ccIrq: 46 }, TIM12: { channels: 2, bits: 16 },
  TIM13: { channels: 1, bits: 16 }, TIM14: { channels: 1, bits: 16 },
};

// the F1's pins of each function (no remap, AFIO's MAPR at its reset; the remaps: F1_REMAPS)
const F1_PINS = {
  SPI1: { NSS: ['PA4'], SCK: ['PA5'], MISO: ['PA6'], MOSI: ['PA7'] }, I2C1: { SCL: ['PB6'], SDA: ['PB7'] },
  USART1: { TX: ['PA9'], RX: ['PA10'] }, USART2: { TX: ['PA2'], RX: ['PA3'] }, USART3: { TX: ['PB10'], RX: ['PB11'] },
  TIM1: { CH1: ['PA8'], CH2: ['PA9'], CH3: ['PA10'], CH4: ['PA11'] }, TIM2: { CH1: ['PA0'], CH2: ['PA1'], CH3: ['PA2'], CH4: ['PA3'] },
  TIM3: { CH1: ['PA6'], CH2: ['PA7'], CH3: ['PB0'], CH4: ['PB1'] }, TIM4: { CH1: ['PB6'], CH2: ['PB7'], CH3: ['PB8'], CH4: ['PB9'] },
};
// the F1's remaps (AFIO's MAPR): a function's bit and its pins then (RM0008 9.3: SPI1_REMAP bit 0, I2C1_REMAP bit 1, USART1_REMAP bit 2)
const F1_REMAPS = {
  I2C1: [1, { SCL: ['PB8'], SDA: ['PB9'] }],
  SPI1: [0, { NSS: ['PA15'], SCK: ['PB3'], MISO: ['PB4'], MOSI: ['PB5'] }],
  USART1: [2, { TX: ['PB6'], RX: ['PB7'] }],
};
// the F4's: pin -> { AF number: [peripheral, signal] } (RM0368's AF1 TIM1/2, AF2 TIM3/4/5, AF3 TIM9/10/11, AF4 I2C1, AF5 SPI1, AF7 USART1/2, AF8 USART6)
const F4_AF = {};
const af = (pin, n, per, sig) => { (F4_AF[pin] ??= {})[n] = [per, sig]; };
[['PA8', 'CH1'], ['PA9', 'CH2'], ['PA10', 'CH3'], ['PA11', 'CH4']].forEach(([p, s]) => af(p, 1, 'TIM1', s));
[['PA0', 'CH1'], ['PA5', 'CH1'], ['PA15', 'CH1'], ['PA1', 'CH2'], ['PB3', 'CH2'], ['PA2', 'CH3'], ['PB10', 'CH3'], ['PA3', 'CH4']].forEach(([p, s]) => af(p, 1, 'TIM2', s));
[['PA6', 'CH1'], ['PB4', 'CH1'], ['PC6', 'CH1'], ['PA7', 'CH2'], ['PB5', 'CH2'], ['PC7', 'CH2'], ['PB0', 'CH3'], ['PC8', 'CH3'], ['PB1', 'CH4'], ['PC9', 'CH4']].forEach(([p, s]) => af(p, 2, 'TIM3', s));
[['PB6', 'CH1'], ['PB7', 'CH2'], ['PB8', 'CH3'], ['PB9', 'CH4']].forEach(([p, s]) => af(p, 2, 'TIM4', s));
[['PA0', 'CH1'], ['PA1', 'CH2'], ['PA2', 'CH3'], ['PA3', 'CH4']].forEach(([p, s]) => af(p, 2, 'TIM5', s));
[['PA2', 'CH1'], ['PA3', 'CH2']].forEach(([p, s]) => af(p, 3, 'TIM9', s));
af('PB8', 3, 'TIM10', 'CH1');
af('PB9', 3, 'TIM11', 'CH1');
[['PB6', 'SCL'], ['PB7', 'SDA'], ['PB8', 'SCL'], ['PB9', 'SDA']].forEach(([p, s]) => af(p, 4, 'I2C1', s));
[['PA4', 'NSS'], ['PA15', 'NSS'], ['PA5', 'SCK'], ['PB3', 'SCK'], ['PA6', 'MISO'], ['PB4', 'MISO'], ['PA7', 'MOSI'], ['PB5', 'MOSI']].forEach(([p, s]) => af(p, 5, 'SPI1', s));
[['PA9', 'TX'], ['PA10', 'RX'], ['PB6', 'TX'], ['PB7', 'RX']].forEach(([p, s]) => af(p, 7, 'USART1', s));
[['PA2', 'TX'], ['PA3', 'RX']].forEach(([p, s]) => af(p, 7, 'USART2', s));
[['PC6', 'TX'], ['PC7', 'RX'], ['PA11', 'TX'], ['PA12', 'RX']].forEach(([p, s]) => af(p, 8, 'USART6', s));

// the ADC's channels' pins (both families: IN0-7 PA0-7, IN8-9 PB0-1, IN10-15 PC0-5)
const ADC_PINS = ['PA0', 'PA1', 'PA2', 'PA3', 'PA4', 'PA5', 'PA6', 'PA7', 'PB0', 'PB1', 'PC0', 'PC1', 'PC2', 'PC3', 'PC4', 'PC5'];

/** A family's map (with a part's own, `part`: the STM32F411CE's, the STM32F446RE's): { peripherals: [{ name, base, enable: { reg, bit } | null, irq, kind }], other, timers, pins (F1:
 *  per peripheral), remaps (F1: per peripheral, [MAPR's bit, its pins]), af (F4: per pin), adcPins, adcsLeft }. */
export function stm32Map(family, part = null) {
  const own = F4_OWN[part] ?? { other: [], af: {} }, list = family === 'f1' ? F1 : [...F4, ...own.peripherals ?? []];
  return {
    family,
    peripherals: list.map(([name, base, reg, bit, irq, kind]) => ({ name, base, enable: reg ? { reg, bit } : null, irq, kind })),
    other: [...(family === 'f1' ? F1_OTHER : F4_OTHER), ...own.other].map(([name, base]) => ({ name, base })),
    timers: Object.fromEntries(Object.entries(TIMERS).map(([n, t]) => [n, { ...t, bits: family === 'f4' && n === 'TIM2' ? 32 : t.bits }])),
    pins: family === 'f1' ? F1_PINS : null,
    remaps: family === 'f1' ? F1_REMAPS : null,
    af: family === 'f4' ? f4Pins(own.af) : null,
    adcPins: ADC_PINS,
    adcsLeft: own.adcsLeft ?? [],
  };
}

const range = (port, from, to) => Array.from({ length: to - from + 1 }, (_, i) => `P${port}${from + i}`);
/** Each part's I/O pins, as its package has them: the STM32F103C8's LQFP48 (PC13-PC15, the oscillator's PD0 and PD1),
 *  the STM32F401RE's LQFP64 (PD2, the oscillator's PH0 and PH1), the STM32F411CE's UFQFPN48 (no PB11; DS10314's table 8),
 *  the STM32F446RE's LQFP64 (no PB11; DS10693's table 10). */
export const PART_PINS = {
  stm32f103c8: [...range('A', 0, 15), ...range('B', 0, 15), ...range('C', 13, 15), 'PD0', 'PD1'],
  stm32f401re: [...range('A', 0, 15), ...range('B', 0, 15), ...range('C', 0, 15), 'PD2', 'PH0', 'PH1'],
  stm32f411ce: [...range('A', 0, 15), ...range('B', 0, 10), ...range('B', 12, 15), ...range('C', 13, 15), 'PH0', 'PH1'],
  stm32f446re: [...range('A', 0, 15), ...range('B', 0, 10), ...range('B', 12, 15), ...range('C', 0, 15), 'PD2', 'PH0', 'PH1'],
};

/** The EXTI lines' interrupts (both families): lines 0-4 their own, 5-9 one, 10-15 one. */
export const EXTI_IRQ = (line) => (line < 5 ? 6 + line : line < 10 ? 23 : 40);
