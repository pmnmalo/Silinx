// The ESP32-C3-DevKitM-1's examples run as the Board Emulator runs them (#6645):
// test/processor-examples-esp32-s3-c3-lib.mjs (the generator's files, the projects and the ESP32-S3-DevKitC-1's runs:
// test/processor-examples-esp32-s3-c3.test.js, #10022: each file within a test file's 15 minutes).
import { ok, esp32BoardTests } from './processor-examples-esp32-s3-c3-lib.mjs';

// (the tools' names here: scripts/related-tests.mjs chooses this file by them, #8675, #10022)
esp32BoardTests('esp32c3', { create: a => ok('new_project_from_example', a), tryIt: a => ok('try_it', a), simulate: a => ok('simulate', a) });
