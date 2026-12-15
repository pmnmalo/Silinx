In short:
- On the Tang Nano 9K, the Tang Primer 20K, the STEP-MXO2, the MachXO3LF Starter Kit and the GateMate Evaluation Board, an example's buttons and switches now go to the board's own ones first, so Try it presses them on the board.

In detail:
- Generated constraints put a design's `btn` and `sw` on the board's own buttons and switches first (a top with BTN_LOW, SW_LOW: #8542), and on the header's only for what the board lacks, one polarity per bus (not on the Tang Primer 25K, whose S1 is on a global clock's pin) (#8479).
