// The processor boards Silinx has, written by hand and apart from the code (core/boards-mcu.js MCU_BOARDS), in the order the
// messages list them: a new board is added here, and the tests that expect the whole list read it.
export const PROCESSOR_BOARD_IDS = [
  'arduino-uno', 'arduino-nano', 'arduino-pro-mini', 'arduino-pro-mini-3v3', 'arduino-mega', 'arduino-leonardo', 'pro-micro', 'pro-micro-3v3',
  'explorer-1632', 'explorer-1632-dspic33', 'explorer-1632-pic32', 'picdem2plus', 'picdem4',
  'pico', 'pico-w', 'pico2', 'pico2-w',
  'esp32-devkitc', 'esp32-devkit-v1', 'esp32-c3-devkitm', 'esp32-s3-devkitc', 'xiao-esp32c3', 'xiao-esp32s3', 'esp32c3-supermini', 'nano-esp32', 'd1-mini', 'nodemcu-v1',
  'microbit-v2', 'nano-33-ble', 'nucleo-f401re', 'nucleo-f446re', 'bluepill', 'blackpill', 'uno-r4-minima', 'uno-r4-wifi',
  'msp-exp430g2et', 'msp-exp430fr2433',
];
/** The list as a message says it. */
export const PROCESSOR_BOARDS_TEXT = PROCESSOR_BOARD_IDS.join(', ');
