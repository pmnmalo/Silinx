In detail:

- **The tablet's Try it test taps SW3 in every browser (#8564):** since #8503 it tapped the board's switch through the
  Chrome DevTools Protocol's touch events (`clickOnBoard`'s `touch`), which Firefox and WebKit do not have; it taps
  with the page's tap, CDP's in Chrome, Playwright's touchscreen in the others, as before #8503.
