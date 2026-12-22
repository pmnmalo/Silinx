In short:

- **Build All keeps the Implementation tab in front:** with the bench open, a build no longer moves the side panel to the
  Design tab, so the devices' marks stay in sight.

In detail:

- **The side panel's tab after a build (#9591):** Build All, a processor's Build and the other commands that write the
  bench open its document again, which brought the Design tab forward as if the user had chosen it. The tab in front now
  stays; the bench's document chosen by the user brings the Design tab forward as before.
