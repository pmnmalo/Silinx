In short:

- **Deleted projects with a date in their name are kept:** a project named with a date and a time (`Lab-202612281530`), or a file deleted from
  one, was removed for good instead of kept 30 days in the `.trash`.

In detail:

- **The `.trash`'s time read from the end of the name (#11431):** the first long number was taken for it, the project's own when its name ends in
  a dash and twelve digits or more, so that what was deleted counted as decades old and was emptied at once. The hidden folder a rename of
  its case alone goes through is read the same way: a deletion meanwhile no longer moves it to the `.trash`.
