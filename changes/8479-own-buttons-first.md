In short:
- On the Tang Nano 9K, the Tang Primer 20K, the STEP-MXO2, the MachXO3LF Starter Kit and the GateMate Evaluation Board, a design's buttons and switches now go to the board's own ones first, so Try it presses them on the board.

In detail:
- Generated constraints put a design's `btn` and `sw` on the board's own buttons and switches first, and on the header's only for what the board lacks, one polarity per bus (not on the Tang Primer 25K, whose S1 is on a global clock's pin); the LEDs stay on the header until the examples read their level (#8479, #8481).
