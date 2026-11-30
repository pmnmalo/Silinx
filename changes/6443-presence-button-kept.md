In short:

- A shared project's button in the header no longer misses a click while people join or leave.

In detail:

- **The shared project's button kept as who is in changes (#6443):** web/js/collab-presence.js made the header's
  button again at each change of the presence (someone joining or leaving, a role, a document), so a click whose press
  fell on the old button and release on the new one reached neither, and the menu did not open (seen as a CI failure of
  collab-edit's #3182, right after a rename during an edit). Its badges and its button are made once and updated in
  place: the badges drawn again, the button's label only when it changes, its menu the participants as they are when it
  is clicked. Test: UI collab-edit (the same button, its label and a badge per participant after the presence is drawn
  again; fails on the old code).
