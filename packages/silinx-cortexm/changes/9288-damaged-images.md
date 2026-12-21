In detail:

- **Damaged images refused (#9288):** `readHex` throws on a file with no end-of-file record, on a character that is not
  hexadecimal (`ZZ` was read as 0) and on a record longer than its count. `readUf2` throws on a file with blocks missing, by
  the blocks' own numbers and totals (`uf2Missing`, exported): in any order, several programs in one file, picotool's
  RP2350-E10 block left out, a total of 0 not checked.
