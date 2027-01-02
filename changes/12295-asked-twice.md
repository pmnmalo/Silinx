In short:

- **Live sharing: a file deleted while you are asked about it:** when an editor deleted or renamed a file while the owner was asked
  which version of it to keep, nobody's changes reached the owner's folder any more until the page was loaded again. They do now.

In detail:

- **An editor's deletion or rename while the owner is asked about another program's change of the file (#12295):** the second question no
  longer waits, in the owner's line of the editors' changes, for that line to end; the tab
  left open gets its save back once the last question about it is answered, never before.
