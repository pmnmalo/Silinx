In short:

- A multi-device project's bench opens on its components again, and its Cable tool shows.

In detail:

- **A multi-device bench's components view and Cable tool (#7632, #7630):** its default view, its components, was set as
  the bench opened but not drawn: the editor drew its parts while taking it for its components (its Components button
  off, its cables not drawable), since the Parts panel draws its board thumbnails lazily (#7616), whose loading had drawn
  the editor again. The editor now draws itself when its view changes (web/js/circuit-editor.js toggleComponents), and
  its Cable tool and Components button are shown at each drawing as the bench is a System's (a System read after the
  bench opened shows them too). Tests: the UI test bench-cable-tool (new: uart-two-fpga, fresh and after a refresh, its
  components, the Cable tool, a cable drawn); the tests #7630 lists pass again.
