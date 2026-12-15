In detail:

- **collab-sources waits for the owner's console line of a deletion (#8584):** the test read the owner's "Changed by an
  editor" lines once, as soon as the deleted file was gone from the disk and the tree; under CI's load the deletion's
  line came later. It now waits for that line, then checks every line as before.
