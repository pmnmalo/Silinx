In detail:

- **The Full View tests wait for the room to settle, not for 600 or 700 ms (#6285):** web/js/layout-fit.js says
  when the room's last change has settled and every drawing's last fit is done (`layoutSettled()`), and the
  schematic's and the other drawings' layout-fit UI tests wait for it, then two frames for a drawing shown
  meanwhile, rather than sleeping 100–200 ms past the 500 ms settle before they assert Full View. A case of its own
  checks it: after the last of two changes' settle, the last fit before it, at once with none pending.
