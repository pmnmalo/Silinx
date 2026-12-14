In detail:

- **The VHDL-93 device's UI test waits for the bench's default view (#8357):** a multi-device project's bench opens in its
  components' view once that view's module has loaded (the editor's `ready`, #7623); the test read the Components button
  before then, left the parts' view untouched, and the components' view that came next never drew F1.
