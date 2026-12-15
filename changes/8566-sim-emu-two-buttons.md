In detail:

- **sim-emu's Spartan-3E Starter Kit test holds its two buttons as a user does (#8566):** it held the knob's push with
  the mouse down and pressed BTN_NORTH with the mouse still down, a second press that Chrome's DevTools Protocol sends
  and WebKit does not; the knob's push is now Shift+clicked, kept pressed (#8512), then BTN_NORTH held.
