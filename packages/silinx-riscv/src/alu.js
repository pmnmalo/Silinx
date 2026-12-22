// silinx-riscv - the M extension's arithmetic (#9232): the high words of a 32 × 32 product, and the divisions with the
// results the standard gives for a divisor of 0 and for the overflow (no exception is raised). Operands and results are
// 32-bit integers, signed as JavaScript's | 0 leaves them.

/** The high 32 bits of the unsigned product. */
export function mulhu(a, b) {
  const al = a & 0xffff, ah = a >>> 16, bl = b & 0xffff, bh = b >>> 16;
  // (each partial sum fits in 2^53: the numbers are exact)
  const mid = ah * bl + Math.floor((al * bl) / 65536);
  const low = al * bh + (mid % 65536);
  return (ah * bh + Math.floor(mid / 65536) + Math.floor(low / 65536)) | 0;
}

/** The high 32 bits of the signed product. */
export const mulh = (a, b) => (mulhu(a, b) - (a < 0 ? b : 0) - (b < 0 ? a : 0)) | 0;

/** The high 32 bits of a signed by b unsigned. */
export const mulhsu = (a, b) => (mulhu(a, b) - (a < 0 ? b : 0)) | 0;

/** Signed division, rounded towards zero: by 0, -1; -2^31 by -1, -2^31 (the | 0 of 2^31). */
export const div = (a, b) => (b === 0 ? -1 : (a / b) | 0);

/** Unsigned division: by 0, 2^32 - 1. */
export const divu = (a, b) => (b === 0 ? -1 : ((a >>> 0) / (b >>> 0)) | 0);

/** The signed remainder, of the dividend's sign: by 0, the dividend. */
export const rem = (a, b) => (b === 0 ? a : (a % b) | 0);

/** The unsigned remainder: by 0, the dividend. */
export const remu = (a, b) => (b === 0 ? a : ((a >>> 0) % (b >>> 0)) | 0);
