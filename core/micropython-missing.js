// Silinx - what a board's MicroPython has and its behavioural node does not (#9745, docs/SPECIFICATION.md, The ESP32): the
// modules of its firmware that the node lacks, so that the ImportError that ends its program says it is Silinx's limit and
// not the program's mistake (a call that is missing says so itself: core/esp32-python.js's _no). The lists: MicroPython
// v1.29.0's ports/esp32, ports/esp8266, ports/nrf and ports/rp2 (their modules and what their manifests freeze), micropython-microbit-v2's.
//
// Isomorphic ES module, no DOM, no imports.

const SHARED = ['_thread', 'dht', 'ds18x20', 'neopixel', 'onewire'];
/** A port's modules its behavioural node does not have, by port (core/esp32-python.js's PORTS). */
export const MISSING_MODULES = {
  esp32: [...SHARED, 'aioespnow', 'bluetooth', 'esp', 'esp32', 'espnow', 'mip', 'network', 'ntptime', 'requests', 'socket', 'ssl', 'umqtt', 'umqtt.robust', 'umqtt.simple', 'webrepl'],
  // (its build for 2 MiB of flash and more, boards/ESP8266_GENERIC/manifest_2MiB.py)
  esp8266: ['aioespnow', 'dht', 'ds18x20', 'esp', 'espnow', 'mip', 'neopixel', 'network', 'ntptime', 'onewire', 'requests', 'socket', 'ssd1306', 'ssl', 'umqtt', 'umqtt.robust', 'umqtt.simple', 'upysh', 'webrepl'],
  rp2: [...SHARED, 'rp2'],
  // (ARDUINO_NANO_33_BLE_SENSE's: its manifest's sensors, its Bluetooth's)
  nrf: ['ble', 'bmi270', 'bmm150', 'hs3003', 'hts221', 'imu', 'lps22h', 'lsm9ds1', 'ubluepy'],
  microbit: ['log', 'neopixel', 'power', 'speech'],
};
// (the board of a port, as its node's messages name it)
const PORT_BOARD = { esp32: 'ESP32', esp8266: 'ESP8266', rp2: 'Pico 2', nrf: 'Nano 33 BLE', microbit: 'micro:bit' };
// (Silinx's own, put there by the node's MQTT interface: core/micropython-net.js)
const BY_MQTT = ['network', 'umqtt', 'umqtt.simple'];

/** A program's traceback `text` on `port`'s node, its last line followed by why when it is the ImportError of a module the
 *  board has and the node does not. */
export function sayMissingModule(text, port = 'esp32') {
  const m = /^ImportError: no module named '([\w.]+)'\s*$/m.exec(text), name = m?.[1];
  if (!name || !MISSING_MODULES[port]?.includes(name)) return text;
  const board = PORT_BOARD[port];
  const why = BY_MQTT.includes(name) ? `on a behavioural ${board} Silinx has it with an MQTT interface only (+ MQTT)` : `the board has it, Silinx's behavioural ${board} does not`;
  return `${text.replace(/\n+$/, '')}\n(${name}: ${why})\n`;
}
