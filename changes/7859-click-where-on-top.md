In detail:

- **The UI tests' clicks land where the element is on top (#7859, #7867):** the harness clicked an element's middle,
  which another one could cover: a board over another on the bench took the Cable tool's click meant for the one under it
  (circuit-cable-add-iface's Uno under the Basys2, system-pic24's terminal), at the scale `fit()` gave on a busy runner.
  It now clicks the nearest point where the element is on top, as one clicks what one sees, else its middle as before.
  Tests only: harness (a partly covered element's click), and every UI test's clicks.
