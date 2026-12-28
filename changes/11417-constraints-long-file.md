In detail:

- **Check Constraints on a long file (#11417):** the check looked each net's line up in the whole text again, so an XDC of 1000 lines
  took half a second and one of 5000 eleven; each name's first line is now looked up once (5000 lines: under 0.1 s). A PCF, a CST or
  a QSF of 100 000 lines was an internal error.
