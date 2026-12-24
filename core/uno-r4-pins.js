// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The Arduino Uno R4s' header pins as their RA4M1's (#10124): the engine's node (core/bench-sim-ra4m1.js) and Show inside
// (core/board-chip-mcu.js) read them. Isomorphic module.

/** The Uno R4 Minima's header pins, each its RA4M1's (Arduino's full pinout of the ABX00080; A4 and A5 are SDA and SCL too). */
export const UNO_R4_MINIMA_PINS = {
  D0: 'P301', D1: 'P302', D2: 'P105', D3: 'P104', D4: 'P103', D5: 'P102', D6: 'P106', D7: 'P107', D8: 'P304', D9: 'P303',
  D10: 'P112', D11: 'P109', D12: 'P110', D13: 'P111', A0: 'P014', A1: 'P000', A2: 'P001', A3: 'P002', A4: 'P101', A5: 'P100',
};

/** The Uno R4 WiFi's (its schematic, ABX00087, sheet 1; its full pinout). */
export const UNO_R4_WIFI_PINS = {
  D0: 'P301', D1: 'P302', D2: 'P104', D3: 'P105', D4: 'P106', D5: 'P107', D6: 'P111', D7: 'P112', D8: 'P304', D9: 'P303',
  D10: 'P103', D11: 'P411', D12: 'P410', D13: 'P102', A0: 'P014', A1: 'P000', A2: 'P001', A3: 'P002', A4: 'P101', A5: 'P100',
};
