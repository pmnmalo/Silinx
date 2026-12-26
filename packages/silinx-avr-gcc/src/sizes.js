// A built program's sizes, from its ELF and its .hex. The same file, byte for byte, in @silinx/avr-gcc and @silinx/msp430-gcc,
// which are published apart (test/gcc-packages-shared.test.js, #11032): change it in both.

/** The RAM an ELF's sections take (.data, .bss, .noinit: msp430-elf-size's data and bss, arduino-cli's recipe.size.regex.data). */
export function dataSize(elf) {
  const v = new DataView(elf.buffer, elf.byteOffset, elf.byteLength), sh = v.getUint32(32, true), n = v.getUint16(48, true), str = v.getUint16(50, true);
  const at = (i) => sh + i * 40, names = v.getUint32(at(str) + 16, true);
  let total = 0;
  for (let i = 0; i < n; i++) {
    let name = '', o = names + v.getUint32(at(i), true);
    while (elf[o]) name += String.fromCharCode(elf[o++]);
    if (['.data', '.bss', '.noinit'].includes(name)) total += v.getUint32(at(i) + 20, true);
  }
  return total;
}

/** The bytes an Intel HEX's data records hold. */
export function hexSize(hex) {
  let n = 0;
  for (const l of String(hex).split(/\r?\n/)) if (/^:[0-9A-Fa-f]{10}/.test(l) && l.slice(7, 9) === '00') n += parseInt(l.slice(1, 3), 16);
  return n;
}
