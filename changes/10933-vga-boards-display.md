In short:

- **The examples complete on three boards with a VGA:** the Tang Nano 9K + VGA, the Tang Primer 25K + VGA and the CrossLink-NX Evaluation
  Board + VGA have the examples' four-digit display, on header pins that their VGA leaves.

In detail:

- **A display on three boards + VGA (part of #10933):** `seg`, `dp` and `an` (active low, at 3.3 V) on the Tang Nano 9K + VGA's J7 and pin 37
  of its J6, the Tang Primer 25K + VGA's J3 and the CrossLink-NX Evaluation Board + VGA's PMOD2 and JP5; New Project's bench has the four
  digits. On the two Tang boards the examples with a display now build, where nextpnr stopped at the ports with no pin. The Tang Nano 9K's
  pins are lines of its HDMI, its LCD connectors and its memory card too, which stay empty with the display; the Board Resources say
  it. The pins by the makers' documents, not tried on a board. A project made before keeps its constraints and its bench.
