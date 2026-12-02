In detail:

- **The relays' limits per address (#6924):** the server's relay (`server/collab-relay.js`) takes at most 16 connections
  waiting for their first message from one remote address (`RELAY_LIMITS.perAddress`, an IPv4-mapped IPv6 address read
  as its IPv4), besides its 256 in all; one more from that address is refused as when the relay is full, while other
  addresses still get in. The Cloudflare relay (`packages/silinx-relay-cloudflare`) refuses a follow of a room its object
  does not hold before accepting its socket, and an object with no socket wakes without reading its storage; with the
  optional rate-limiting binding `RATE_LIMITER` (a commented example in its `wrangler.toml`, its README), each address's
  WebSockets past their rate are refused (429) before a room is reached.
