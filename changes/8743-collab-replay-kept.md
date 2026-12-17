In detail:

- **Live sharing: an editor's frame passed once goes no further, also after its room is made again (#8743):** the
  room's editors' last counters are kept in a Cloudflare relay's storage across a sleep, and in the owner's page's
  record of its share across a reload of the page that hosts the room.
