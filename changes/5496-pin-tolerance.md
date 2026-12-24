In detail:

- Which pins of a 3.3 V processor board take 5 V, pin by pin from each chip's data sheet with its condition and its source
  (`core/board-description.js`); none of the ESP32s', the ESP8266's, the nRF52840's and
  the MSP430s'; not known where no source was read (the RP2040, the nRF52833, the FPGAs). The switches,
  buttons and LEDs of a board are drawn at their own pin's level (the Nexys A7's SW8 and SW9 at 1.8 V, the DE2-115's at
  2.5 V), not all at 3.3 V (part of #5496).
