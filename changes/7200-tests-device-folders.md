In detail:
- The tests run on device folders by default, as the product does (#7200 step 1): test/server-helpers.js and test/ui/harness.js set SILINX_DEVICE_FOLDERS unless a test file asks the root layout; the per-file lines removed and every test file moved to the device's folder; the UI tests circuit-boards and processor-board with the MSP430 LaunchPads (#7417).
