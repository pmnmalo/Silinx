In detail:

- **TI's MSP430-GCC versions in the private-data check (#6648):** the check read TI's release and GCC version numbers (four
  numbers each) as addresses; they are allowed in @silinx/msp430-gcc's files, its tests and workflow, and in any commit's
  message (a rebase merge changes the hashes an entry would name), so the release's scan of main's history passes. Test:
  private-data (allowed there, still found in any other file, another four-number address still found in a message).
