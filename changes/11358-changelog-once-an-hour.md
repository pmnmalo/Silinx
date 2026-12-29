In detail:

- **The check for updates at start-up asks GitHub for a newer release's changelog at most once an hour (#11358):** it was asked at
  every start while the newer release was out, though About says "at most once an hour" of both addresses. It is now kept with the
  release for that hour, the dialog showing the same; *Check for Updates…* by hand still asks each time.
