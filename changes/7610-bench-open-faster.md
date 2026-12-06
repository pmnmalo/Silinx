In short:

- **A project opens faster with its bench open:** the bench's Parts panel no longer holds the page for seconds while
  it draws its parts' thumbnails (about 3 s less on a reload in the browser edition).

In detail:

- **The circuit editor's Parts panel measures its thumbnails together (#7610):** each part's drawing was measured with
  a layout of the whole page of its own, and each board's drawing that loaded had the panel and the editor drawn again
  on its own: some 150 layouts and 40 redraws of a page holding the bench, 2 s of `getBBox` in one task. The panel's new
  thumbnails are now measured in one pass, and the boards' drawings that load within 50 ms told once; the same
  thumbnails. A UI test counts the passes and the times told.
