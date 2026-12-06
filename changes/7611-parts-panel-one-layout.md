In short:

- **A circuit opens quicker:** its Parts panel's previews are measured together, not one by one (a project's bench open: a
  second and more saved, at each refresh too).

In detail:

- **The Parts panel's previews measured together (#7611):** a circuit opened (a project's bench, a .circ.json) drew its
  Parts panel's ~290 previews, each fitted to its drawing's box by measuring it off the page alone: a layout of the whole
  page for each part (1.2 s of the bench's 1.6 s on a small two-device project; a refresh with the bench open about 5.5 s
  against 0.2 s without it). Now the previews drawn in one go are measured together, in one microtask, before the page
  is drawn: bench opened 1.6 → 0.5 s of work, the refresh 5.6 → 1.6–2.0 s; the previews' fits as before. Test: UI
  circuit-parts-fit (new: the measures counted, one for the panel's first drawing instead of one per part; the fits).
