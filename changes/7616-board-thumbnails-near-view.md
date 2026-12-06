In short:

- **A circuit opens quicker still:** the Parts panel's board thumbnails are drawn as their rows come into view, not all
  at once (a refresh with a project's bench open: about 2.4 s → under 1 s).

In detail:

- **The Parts panel's board thumbnails drawn near the list's view (#7616):** the Boards group drew each of its 67
  boards' whole drawings as its thumbnail as a circuit opened, 22,000 of the page's 27,000 elements, though only a few
  rows are in view: the page's first layout of them took a second and more (the panel's measure, the side panel's and the
  tab bar's fits each paying it). Now a board's thumbnail is drawn when its row comes near the list's view (an
  IntersectionObserver on the list), an empty preview of its size till then; the other groups as before. A refresh with
  the bench open, in a wide window: 2.3–2.5 s → 0.6–1.0 s, the page 27,317 → 10,318 elements. Tests: UI
  circuit-parts-fit (the boards drawn as a circuit opens counted, 17 of 67, and one scrolled to drawn), circuit-board-
  thumbnails (each row scrolled to).
