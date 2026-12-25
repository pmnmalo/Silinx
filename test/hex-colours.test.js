// The colours written in the interface's code (#4763): a hex colour literal in web/js ('#15428b', `#fff`) is a colour
// that stays the same in the dark themes, unless it is a board's or a print's own. Their number per file only goes
// down: a file may not have more than LIMITS says, a file not listed none; one with fewer has its limit lowered here
// (the ratchet kept tight). A colour of the interface is a theme's variable (web/css/theme.css, its dark themes), read
// by the code (SSim's: web/js/isim-colors.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const ROOT = path.resolve(import.meta.dirname, '..');
const HEX = /['"`]#(?:[0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{3,4})\b/g;
// the most each file may have (web/js/<file>), at #4763 (a board drawn since, its own colours: the Zybo Z7's and the Arty
// Z7's, #4684; the old view's LEDs' glows their own colours since (its emulator-paint.js gone with #8372 phase 6); the breadboard of the modules on a board's Pmods,
// #5641; the ESP32 DevKitC's, #5807; the Raspberry Pi Pico's, #5898; the STEP-MXO2's and the MachXO3LF Starter Kit's, #6184;
// the GateMate Evaluation Board's, #6748, its reset button's red cap, #10729; the Arty S7's and the EDGE Spartan 6's, #6750; the Terasic boards', #6755, #6758; the iCEstick's, #6637; the UPduino
// v3's, #6638; the Arty A7's, #6635; the Cmod A7's, #6636; the Colorlight i5's, #6640; the ESP32-C3's and S3's DevKits' RGB LED, #6645; the Blue Pill's and the Nucleo-F401RE's, #6647; the Arduino Pro Mini's and the Pro Micro's, #10121)
const LIMITS = {
  'devmenu-pointer.js': 8, 'editor-icons.js': 77, 'emulator-atlys.js': 52, 'emulator-basys2.js': 42,
  'emulator-arduino.js': 7, 'emulator-arduino-pro-mini.js': 2, 'emulator-arduino-pro-micro.js': 4, 'emulator-arty-s7.js': 37, 'emulator-arty-z7.js': 52, 'emulator-pynq-z1.js': 63, 'emulator-pynq-z2.js': 36, 'emulator-cora-z7.js': 27, 'emulator-arty-a7.js': 27, 'emulator-basys3.js': 32, 'emulator-boolean.js': 24, 'emulator-cmod-s6.js': 16, 'emulator-cmod-a7.js': 25, 'emulator-certus-nx-versa.js': 31, 'emulator-colorlight-i5.js': 33, 'emulator-de1-soc.js': 46, 'emulator-de10-nano.js': 33, 'emulator-de2-115.js': 50, 'emulator-de0-cv.js': 16, 'emulator-de0-nano.js': 6, 'emulator-de10-lite.js': 6, 'emulator-edge-spartan6.js': 47, 'emulator-elbert-v2.js': 58, 'emulator-esp32.js': 11, 'emulator-esp32-devkit.js': 1, 'emulator-gatemate-evb.js': 28, 'emulator-crosslink-nx-evn.js': 31, 'emulator-pico.js': 10, 'emulator-stm32.js': 26, 'emulator-msp430.js': 30,
  'emulator-icebreaker.js': 36, 'emulator-icestick.js': 23, 'emulator-machxo3-sk.js': 21, 'emulator-step-mxo2.js': 17, 'emulator-terasic.js': 13, 'emulator-mimas-v2.js': 61, 'emulator-nexys-a7.js': 39, 'emulator-nexys2.js': 54,
  'emulator-nexys3.js': 44, 'emulator-papilio-one.js': 25, 'emulator-pcb.js': 8,
  'emulator-s3-starter.js': 44, 'emulator-s3a.js': 73, 'emulator-s3e.js': 59, 'emulator-tangnano9k.js': 35, 'emulator-tangnano20k.js': 37, 'emulator-tangnano4k.js': 23, 'emulator-tangnano1k.js': 21, 'emulator-tangprimer20k.js': 41, 'emulator-tangprimer25k.js': 25, 'emulator-upduino.js': 28, 'emulator-urbana.js': 29, 'emulator-realdigital.js': 25,
  'emulator-orangecrab.js': 31, 'emulator-ulx3s.js': 36, 'emulator-zybo-z7.js': 53, 'emulator-style.js': 2, 'fpgaview.js': 22, 'fsm-look.js': 1, 'icons.js': 180,
  'isim-colors.js': 25, 'isim-draw-wave.js': 1, 'isim-draw.js': 16, 'isim-print.js': 21, 'isim-stimuli.js': 2,
  'isim.js': 73, 'print.js': 1, 'schematic-export.js': 1, 'schematic-view.js': 13, 'truthtable.js': 10,
  'emulator-d1mini.js': 10, 'emulator-nodemcu.js': 7, 'emulator-nano33.js': 8, 'emulator-blackpill.js': 7, 'emulator-nano-esp32.js': 2, 'emulator-devkit-v1.js': 4,   // (the ESP8266 boards' and the ESP32 DevKit V1's, #10123; the Nano 33 BLE Rev2's, #10124; the Black Pill's, #10122; the Nano ESP32's, #10123)
  'about-dialog.js': 2,   // (the About dialog's logo, out of wizards.js, #8890)
};

/** The hex colour literals of each of the given sources: { file: count } (none: not listed). */
function hexCounts(sources) {
  const out = {};
  for (const [f, text] of Object.entries(sources)) { const n = (text.match(HEX) || []).length; if (n) out[f] = n; }
  return out;
}

test('#4763 the counter: quoted hex colours, not other # words', () => {
  assert.deepEqual(hexCounts({ a: "c = '#15428b'; d = \"#fff\"; e = `#ffcc00aa`", b: "x = '#issue'; y = '#12'; z = 'a#fff'; /* #fff */", c: '' }), { a: 3 });
});

test('#4763 the hex colour literals of web/js only go down', () => {
  const files = execFileSync('git', ['ls-files', 'web/js'], { cwd: ROOT, encoding: 'utf8' }).trim().split('\n').filter((f) => f.endsWith('.js'));
  const now = hexCounts(Object.fromEntries(files.map((f) => [f.slice('web/js/'.length), fs.readFileSync(path.join(ROOT, f), 'utf8')])));
  const over = Object.entries(now).filter(([f, n]) => n > (LIMITS[f] ?? 0)).map(([f, n]) => `${f}: ${n} (at most ${LIMITS[f] ?? 0}: a theme's variable instead)`);
  const under = Object.entries(LIMITS).filter(([f, n]) => (now[f] ?? 0) < n).map(([f, n]) => `${f}: ${now[f] ?? 0} (its limit ${n}: lower it here)`);
  assert.deepEqual([...over, ...under], []);
});
