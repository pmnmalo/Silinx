// silinx-cortexm - the RP2350's boot ROM, emulated (#7038, phase 2; the Pico SDK's boot/bootrom_constants.h,
// pico/bootrom.h, boot/picobin.h and the pico-bootrom-rp2350 sources): Raspberry Pi's ROM is not run (it needs the
// redundancy coprocessor, the OTP, the SHA-256 and the glitch detectors, none of which a program sees); a ROM of the
// same shape is, its work done in JavaScript at its BKPTs (the core's onBkpt, only for a BKPT in the ROM):
//   - its header: the vector table (the reset into the boot), 'Mu' and the version (2.4) at 0x10, the ROM table's
//     address at 0x14, rom_table_lookup(code, mask)'s at 0x16 and 0x18 (the Pico SDK 2.0's, MicroPython 1.24's, calls the
//     one at 0x18 for a function's address; the later SDKs' the one at 0x16);
//   - the boot (the flash's): the first PICOBIN block in the flash's first 4 KB, its IMAGE_DEF (an Arm Secure
//     executable; a Non-secure or RISC-V one refused), its VECTOR_TABLE item or the flash's start, its ENTRY_POINT item
//     or the vector table's SP and reset; MSPLIM 0, MSP, VTOR set and the entry called in Thread mode, as the ROM's
//     launch does; BOOTRAM cleared, its XIP setup function a BX LR; USBCTRL out of reset; no image: the run stops (BOOTSEL's USB not emulated);
//   - its functions (the ROM table's Arm Secure entries; a 16-bit pointer each to a BKPT and a BX LR): the flash's
//     (connect, exit and enter XIP, flush: nothing to do; erase in 4 KB sectors, program in 256-byte pages as NOR flash
//     programs, AND-ed; flash_op; the runtime to storage address), reboot (a normal one after its delay, the part's;
//     BOOTSEL and the others not emulated), get_sys_info, otp_access (reads: the chip's ID rows; writes refused),
//     bootrom_state_reset; the others (partitions, chaining, the Non-secure API) said not emulated, returning
//     BOOTROM_ERROR_NOT_PERMITTED; its data ('GR' the git revision, 'FD' the flash's device info, 'PT' no partition
//     table, 'XF' the XIP setup function).

export const ROM_SIZE = 0x8000;
const BOOT = 0x100, DEAD = 0x104, LOOKUP = 0x108, FUNCTIONS = 0x200, DATA = 0x800, TABLE = 0x1000;
const FLASH = 0x10000000, BOOTRAM = 0x400e0000, DEVINFO = BOOTRAM + 0x3f0;
const BKPT_BOOT = 0xb0, BKPT_LOOKUP = 0xb1, BKPT_FUNCTION = 0xb2;
const RT_FLAG_FUNC_ARM_SEC = 0x4, RT_FLAG_DATA = 0x40;
const ERR = { NOT_PERMITTED: -4, INVALID_ARG: -5, INVALID_ADDRESS: -10, BAD_ALIGNMENT: -11, BUFFER_TOO_SMALL: -13 };
const MARKER_START = 0xffffded3, MARKER_END = 0xab123579;

const code = (s) => s.charCodeAt(0) | (s.charCodeAt(1) << 8);
const hex = (v) => `0x${(v >>> 0).toString(16).toUpperCase().padStart(8, '0')}`;

// the functions, in the ROM table's order (each at FUNCTIONS + 4 × its index)
const NAMES = {
  IF: 'connect_internal_flash', EX: 'flash_exit_xip', RE: 'flash_range_erase', RP: 'flash_range_program',
  FC: 'flash_flush_cache', CX: 'flash_enter_cmd_xip', RA: 'flash_reset_address_trans', XM: 'flash_select_xip_read_mode',
  FA: 'flash_runtime_to_storage_addr', FO: 'flash_op', RB: 'reboot', GS: 'get_sys_info', GP: 'get_partition_table_info',
  LP: 'load_partition_table', AB: 'pick_ab_partition', GB: 'get_b_partition', GU: 'get_uf2_target_partition',
  CI: 'chain_image', EB: 'explicit_buy', OA: 'otp_access', SR: 'bootrom_state_reset', RC: 'set_rom_callback',
  SC: 'secure_call', SP: 'set_ns_api_permission', VB: 'validate_ns_buffer',
};
const CODES = Object.keys(NAMES);
const DATA_CODES = ['GR', 'FD', 'PT', 'XF'];

/** The ROM's bytes: its header, its stubs, its data and its table. */
export function romImage() {
  const rom = new Uint8Array(ROM_SIZE), view = new DataView(rom.buffer);
  const w32 = (a, v) => view.setUint32(a, v >>> 0, true), w16 = (a, v) => view.setUint16(a, v, true);
  w32(0x00, 0xf0000000);   // (the ROM's invalid stack pointer)
  w32(0x04, BOOT | 1); w32(0x08, DEAD | 1); w32(0x0c, DEAD | 1);
  rom.set([0x4d, 0x75, 2, 4], 0x10);   // 'Mu', version 2.4
  w16(0x14, TABLE); w16(0x16, LOOKUP | 1); w16(0x18, LOOKUP | 1);
  const bkpt = (imm) => 0xbe00 | imm, BX_LR = 0x4770;
  w16(BOOT, bkpt(BKPT_BOOT)); w16(BOOT + 2, 0xe7fe);
  w16(DEAD, 0xe7fe);   // (b .)
  w16(LOOKUP, bkpt(BKPT_LOOKUP)); w16(LOOKUP + 2, BX_LR);
  CODES.forEach((_, i) => { w16(FUNCTIONS + 4 * i, bkpt(BKPT_FUNCTION)); w16(FUNCTIONS + 4 * i + 2, BX_LR); });
  // the data: the git revision; pointers to the flash's device info, the partition table (none), the XIP setup
  w32(DATA, 0); w32(DATA + 4, DEVINFO); w32(DATA + 8, 0); w32(DATA + 12, BOOTRAM | 1);
  let t = TABLE;
  CODES.forEach((c, i) => { w16(t, code(c)); w16(t + 2, RT_FLAG_FUNC_ARM_SEC); w16(t + 4, (FUNCTIONS + 4 * i) | 1); t += 6; });
  DATA_CODES.forEach((c, i) => { w16(t, code(c)); w16(t + 2, RT_FLAG_DATA); w16(t + 4, DATA + 4 * i); t += 6; });
  w16(t, 0);
  return rom;
}

/** The first PICOBIN block in `bytes`' first 4 KB (at `base`): { imageType, vectorTable, entry, sp }, or null. */
function findImageDef(bytes, base = FLASH) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const limit = Math.min(4096, bytes.length - 8);
  for (let at = 0; at < limit; at += 4) {
    if (view.getUint32(at, true) !== MARKER_START) continue;
    const def = { at: base + at, imageType: null, vectorTable: null, entry: null, sp: null };
    let p = at + 4;
    while (p < bytes.length - 4) {
      const type = bytes[p], words = type & 0x80 ? view.getUint16(p + 1, true) : bytes[p + 1];
      if (type === 0xff) { p += 4; break; }   // LAST: then the next block's offset and the end marker
      if (!words) break;
      if (type === 0x42) def.imageType = view.getUint16(p + 2, true);
      else if (type === 0x03) def.vectorTable = view.getUint32(p + 4, true);
      else if (type === 0x44) { def.entry = view.getUint32(p + 4, true); def.sp = view.getUint32(p + 8, true); }
      p += 4 * words;
    }
    if (p + 8 <= bytes.length && view.getUint32(p + 4, true) === MARKER_END && def.imageType !== null) return def;
  }
  return null;
}

/** The boot ROM of a part (rp2350.js): its BKPTs served. */
export class BootRom {
  constructor(soc) {
    this.soc = soc;
    this.random = [0x5eed0001, 0x5eed0002, 0x5eed0003, 0x5eed0004];
    soc.cpu.onBkpt = (imm, cpu) => this.bkpt(imm, cpu);
  }

  /** A BKPT: the ROM's (true: served), or the program's. */
  bkpt(imm, cpu) {
    if (cpu.pc >= ROM_SIZE) return false;
    if (imm === BKPT_BOOT) { this.boot(); return true; }
    if (imm === BKPT_LOOKUP) { cpu.r[0] = this.lookup(cpu.r[0], cpu.r[1]); return true; }
    if (imm === BKPT_FUNCTION) {
      const c = CODES[(cpu.pc - FUNCTIONS) >> 2];
      if (!c) return false;
      cpu.r[0] = this.call(c, cpu.r) >>> 0;
      return true;
    }
    return false;
  }

  /** rom_table_lookup(code, mask): the value of the entry's first flag in `mask`, else 0. */
  lookup(c, mask) {
    const bus = this.soc.bus;
    for (let t = TABLE; ; ) {
      const ec = bus.read(t, 2);
      if (!ec) return 0;
      const flags = bus.read(t + 2, 2);
      let p = t + 4;
      if (ec === (c & 0xffff)) {
        for (let b = 0; b < 16; b++) {
          if (!(flags & (1 << b))) continue;
          if (mask & (1 << b)) return bus.read(p, 2);
          p += 2;
        }
        return 0;
      }
      for (let b = 0; b < 16; b++) if (flags & (1 << b)) p += 2;
      t = p;
    }
  }

  /** The launch of the flash's image (varm_launch_image.c's for an Arm Secure executable). */
  boot() {
    const soc = this.soc, cpu = soc.cpu, bus = soc.bus;
    soc.bootram.bytes.fill(0);
    bus.write(BOOTRAM, 2, 0x4770);           // the XIP setup function: BX LR
    bus.write(DEVINFO, 2, 0x0a00);           // the flash's device info: CS0 4 MB (4 KB << 10)
    const def = findImageDef(soc.flash.bytes);
    if (!def) { cpu.stop('no bootable image in the flash (no PICOBIN block with an IMAGE_DEF in its first 4 KB): the boot ROM would wait in BOOTSEL mode, which is not emulated'); return; }
    const type = def.imageType;
    if ((type & 15) !== 1 || ((type >>> 4) & 3) === 1 || ((type >>> 8) & 7) !== 0) {
      const why = (type & 15) !== 1 ? 'not an executable' : ((type >>> 4) & 3) === 1 ? 'a Non-secure executable' : 'not for the Arm cores';
      cpu.stop(`the flash's image is ${why} (IMAGE_TYPE ${hex(type)} at ${hex(def.at)}): the boot ROM does not launch it`);
      return;
    }
    soc.resets.held &= ~(1 << 28);   // (USBCTRL out of reset, as the ROM leaves it: the SDK reads it before resetting it)
    const vt = def.vectorTable ?? FLASH;
    const sp = def.sp ?? bus.read(vt, 4), pc = def.entry ?? bus.read(vt + 4, 4);
    cpu.v8.msplim = 0;
    cpu.msp = sp;
    cpu.scs.vtor = vt & 0xffffff80;
    cpu.r[14] = DEAD | 1;
    cpu.t = pc & 1;
    cpu.next = (pc & ~1) >>> 0;
  }

  /** ROM function `c` called with r0-r3: its return value. */
  call(c, r) {
    const soc = this.soc;
    switch (c) {
      case 'IF': case 'EX': case 'FC': case 'CX': case 'RA': case 'XM': case 'SR': return 0;
      case 'RE': return this.flash(0, r[0], r[1]);
      case 'RP': return this.flash(1, r[0], r[2], r[1]);
      case 'FA': return this.storage(r[0]);
      case 'FO': {
        const flags = r[0], op = (flags >>> 16) & 7;
        let a = r[1];
        if (flags & 1) { a = this.storage(a); if (a < 0) return a; }
        return op > 2 ? ERR.INVALID_ARG : this.flash(op, a, r[2], r[3]);
      }
      case 'RB': return this.reboot(r[0], r[1]);
      case 'GS': return this.sysInfo(r[0], r[1], r[2]);
      case 'OA': return this.otp(r[0], r[1], r[2]);
      default:
        soc.say(`the boot ROM's ${NAMES[c]} is not emulated: it returns BOOTROM_ERROR_NOT_PERMITTED`, `rom-${c}`);
        return ERR.NOT_PERMITTED;
    }
  }

  /** A flash address of the program's (XIP, its aliases) as the flash's own (storage), or INVALID_ADDRESS. */
  storage(a) {
    const size = this.soc.flash.size;
    for (const base of [0x10000000, 0x14000000, 0x1c000000]) if (a >= base && a < base + size) return a - base;
    return ERR.INVALID_ADDRESS;
  }

  /** The flash's sectors erased (op 0, 4 KB aligned), pages programmed (op 1, 256 aligned, from `buf`: NOR's AND)
   *  or read (op 2, into `buf`), at storage address `a`, `n` bytes. */
  flash(op, a, n, buf = 0) {
    const f = this.soc.flash.bytes, bus = this.soc.bus;
    if (a + n > f.length) return ERR.INVALID_ADDRESS;
    if (op === 0) {
      if ((a | n) & 0xfff) return ERR.BAD_ALIGNMENT;
      f.fill(0xff, a, a + n);
    } else if (op === 1) {
      if ((a | n) & 0xff) return ERR.BAD_ALIGNMENT;
      for (let i = 0; i < n; i++) f[a + i] &= bus.read(buf + i, 1);
    } else for (let i = 0; i < n; i++) bus.write(buf + i, 1, f[a + i]);
    return 0;
  }

  /** reboot(flags, delay_ms): a normal reboot after its delay; the others not emulated. */
  reboot(flags, delayMs) {
    const type = flags & 15;
    if (type !== 0) {
      this.soc.say(`the boot ROM's reboot of type ${type} (${['normal', '', 'BOOTSEL', 'a RAM image', 'a flash update'][type] || 'other'}) is not emulated: it returns BOOTROM_ERROR_NOT_PERMITTED`, `rom-reboot-${type}`);
      return ERR.NOT_PERMITTED;
    }
    this.soc.rebootAfter(Math.max(1, delayMs) * 1e9);
    return 0;
  }

  /** get_sys_info(buffer, words, flags): word 0 the flags answered, then each one's words in their order. */
  sysInfo(buf, size, flags) {
    const parts = [[0x1, [1, 0x00000001, 0x00002350]], [0x2, [0]], [0x4, [0]], [0x8, [0x0a00]], [0x10, this.random], [0x20, [0, 0]], [0x40, [0, 0, 0, 0]]];
    const out = [0];
    for (const [f, words] of parts) if (flags & f) { out[0] |= f; out.push(...words); }
    if (out.length > size) return ERR.BUFFER_TOO_SMALL;
    out.forEach((w, i) => this.soc.bus.write(buf + 4 * i, 4, w));
    return out.length;
  }

  /** otp_access(buf, len, cmd): rows read (ECC: 2 bytes each, raw: 4), the chip's ID in rows 0-3; writes refused. */
  otp(buf, len, cmd) {
    if (cmd & (1 << 16)) { this.soc.say('the boot ROM\'s otp_access: writing the OTP is not emulated (refused)', 'rom-otp-write'); return ERR.NOT_PERMITTED; }
    const ecc = (cmd & (1 << 17)) !== 0, row0 = cmd & 0xffff, per = ecc ? 2 : 4;
    if (len % per) return ERR.BAD_ALIGNMENT;
    const ids = [0x0001, 0x2350, 0x5110, 0x7038];
    for (let i = 0; i < len / per; i++) {
      const v = ids[row0 + i] ?? 0;
      for (let b = 0; b < per; b++) this.soc.bus.write(buf + per * i + b, 1, b < 2 ? (v >>> (8 * b)) & 0xff : 0);
    }
    return 0;
  }
}
