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
