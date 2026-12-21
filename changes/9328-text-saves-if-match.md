In short:

- **A text file changed by another program just before the editor saves** is no longer overwritten: Silinx asks which
  version to keep.

In detail:

- **A text editor's save written over the text its editor had only (#9328):** it was sent with no precondition, so a
  change made outside that the page was not told of yet (the autosave coming first, the events' stream broken) was
  replaced, unasked. It is now sent with its `If-Match`, as a bench's, and a file found changed or deleted is not written:
  "File Changed on Disk" asks, once. The page's own writes, CRLF line ends and a byte order mark raise no question. A
  shared project's wrapper of `api.writeFile` no longer drops the `If-Match`: a bench's reaches the server too.
- **Two tabs saving a text file at once (#9328):** the second save asks which version to keep when the two texts differ,
  instead of replacing the first one's unasked (#4859); no question when they are the same.
