// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The STM32 headers' generated parts (#6647, phase 2; core/stm32-header-f1.js, -f4.js): the IRQn enumeration from a
// part's vector names, and the bit definitions' #define lines. Isomorphic ES module, no DOM.

const CORE = [['NonMaskableInt', -14], ['HardFault', -13], ['MemoryManagement', -12], ['BusFault', -11], ['UsageFault', -10],
  ['SVCall', -5], ['DebugMonitor', -4], ['PendSV', -2], ['SysTick', -1]];

/** IRQn_Type's members: the core's exceptions (negative: SysTick_IRQn -1…), then each named interrupt at its position. */
export function enumIrqs(irqs) {
  const lines = [...CORE.map(([n, v]) => `  ${n}_IRQn = ${v},`), ...irqs.map((n, i) => (n ? `  ${n}_IRQn = ${i},` : null)).filter(Boolean)];
  return lines.join('\n');
}

/** #define lines: with `raw`, of (name, value) pairs; else of (name, bit) pairs, a bit's mask (1UL << bit). */
export function bits(list, { raw = false } = {}) {
  const out = [];
  for (let i = 0; i < list.length; i += 2) out.push(`#define ${list[i]} ${raw ? list[i + 1] : `(1UL << ${list[i + 1]})`}`);
  return out.join('\n');
}

/** The SPI's bits (#9039: both families' SPI_TypeDef, RM0008 25.5 and RM0368 20.5): CR1, CR2, SR. */
export const SPI_BITS = ['SPI_CR1_CPHA', 0, 'SPI_CR1_CPOL', 1, 'SPI_CR1_MSTR', 2, 'SPI_CR1_BR_0', 3, 'SPI_CR1_BR_1', 4, 'SPI_CR1_BR_2', 5,
  'SPI_CR1_SPE', 6, 'SPI_CR1_LSBFIRST', 7, 'SPI_CR1_SSI', 8, 'SPI_CR1_SSM', 9, 'SPI_CR1_RXONLY', 10, 'SPI_CR1_DFF', 11,
  'SPI_CR1_CRCNEXT', 12, 'SPI_CR1_CRCEN', 13, 'SPI_CR1_BIDIOE', 14, 'SPI_CR1_BIDIMODE', 15,
  'SPI_CR2_RXDMAEN', 0, 'SPI_CR2_TXDMAEN', 1, 'SPI_CR2_SSOE', 2, 'SPI_CR2_ERRIE', 5, 'SPI_CR2_RXNEIE', 6, 'SPI_CR2_TXEIE', 7,
  'SPI_SR_RXNE', 0, 'SPI_SR_TXE', 1, 'SPI_SR_CHSIDE', 2, 'SPI_SR_UDR', 3, 'SPI_SR_CRCERR', 4, 'SPI_SR_MODF', 5, 'SPI_SR_OVR', 6,
  'SPI_SR_BSY', 7];

/** The I²C's bits (#9039: both families' I2C_TypeDef, RM0008 26.6 and RM0368 18.6): CR1, CR2, SR1, SR2, CCR. */
export const I2C_BITS = ['I2C_CR1_PE', 0, 'I2C_CR1_SMBUS', 1, 'I2C_CR1_SMBTYPE', 3, 'I2C_CR1_ENARP', 4, 'I2C_CR1_ENPEC', 5,
  'I2C_CR1_ENGC', 6, 'I2C_CR1_NOSTRETCH', 7, 'I2C_CR1_START', 8, 'I2C_CR1_STOP', 9, 'I2C_CR1_ACK', 10, 'I2C_CR1_POS', 11,
  'I2C_CR1_PEC', 12, 'I2C_CR1_ALERT', 13, 'I2C_CR1_SWRST', 15,
  'I2C_CR2_ITERREN', 8, 'I2C_CR2_ITEVTEN', 9, 'I2C_CR2_ITBUFEN', 10, 'I2C_CR2_DMAEN', 11, 'I2C_CR2_LAST', 12,
  'I2C_SR1_SB', 0, 'I2C_SR1_ADDR', 1, 'I2C_SR1_BTF', 2, 'I2C_SR1_ADD10', 3, 'I2C_SR1_STOPF', 4, 'I2C_SR1_RXNE', 6,
  'I2C_SR1_TXE', 7, 'I2C_SR1_BERR', 8, 'I2C_SR1_ARLO', 9, 'I2C_SR1_AF', 10, 'I2C_SR1_OVR', 11, 'I2C_SR1_PECERR', 12,
  'I2C_SR1_TIMEOUT', 14, 'I2C_SR1_SMBALERT', 15,
  'I2C_SR2_MSL', 0, 'I2C_SR2_BUSY', 1, 'I2C_SR2_TRA', 2, 'I2C_SR2_GENCALL', 4, 'I2C_SR2_DUALF', 7,
  'I2C_CCR_DUTY', 14, 'I2C_CCR_FS', 15];
