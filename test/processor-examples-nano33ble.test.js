// The Nano 33 BLE Rev2's examples run as the Board Emulator runs them (#10124): test/processor-examples-esp32-s3-c3-lib.mjs, the
// ESP32-C3-DevKitM-1's controls and times on its own pins and its shield, its inputs on pins of their own (the generator's files and the projects:
// test/processor-examples-esp32-s3-c3.test.js; each file within a test file's 15 minutes, #10022).
import { ok, esp32BoardTests } from './processor-examples-esp32-s3-c3-lib.mjs';

// (the tools' names here: scripts/related-tests.mjs chooses this file by them, #8675, #10022)
esp32BoardTests('nano33ble', { create: a => ok('new_project_from_example', a), tryIt: a => ok('try_it', a), simulate: a => ok('simulate', a) });
