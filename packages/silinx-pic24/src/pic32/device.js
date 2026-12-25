// silinx-pic24 - the PIC32MX chips as data (#5506): the memories of each and where they are, by physical address (the
// fixed mapping gives the program its virtual ones: cpu.js's translate), and its configuration words.

/** Where the PIC32MX's memories are, by physical address. */
export const RAM_BASE = 0x00000000, FLASH_BASE = 0x1d000000, SFR_BASE = 0x1f800000, BOOT_BASE = 0x1fc00000;
/** The first instruction after a reset, by virtual address: the boot flash's, uncached. */
export const RESET_VECTOR = 0xbfc00000;

/** The PIC32MX360F512L, the Explorer 16/32's plug-in module's. shadowSets: the register sets besides the first. */
export const PIC32MX360F512L = {
  name: 'PIC32MX360F512L',
  ramBytes: 32 * 1024,
  flashBytes: 512 * 1024,
  bootBytes: 12 * 1024,
  sfrBytes: 1024 * 1024,
  /** The configuration words' physical addresses: the boot flash's last four. */
  config: { DEVCFG3: 0x1fc02ff0, DEVCFG2: 0x1fc02ff4, DEVCFG1: 0x1fc02ff8, DEVCFG0: 0x1fc02ffc },
  shadowSets: 1,
};
