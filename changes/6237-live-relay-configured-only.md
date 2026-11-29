In short:

- **The MCP's Cloudflare relay:** `live_relay` sets only a relay that `config.json`'s `relay.relays` names (you add it
  there); an assistant can no longer pick a relay of its own for live sharing.

In detail:

- **The MCP's live relay only one the user's settings name (#6237):** `live_relay`'s `set` refuses an address that
  `relay.relays` (a `FILE_ONLY` setting) does not name, before any check and keeping nothing, its message saying the
  user sets another relay (the interface, or `relay.relays`); `share_project` (`relay: true`, `via: cloudflare`) and
  `follow_project` pass the relay set through `serverOf`'s check, so one set earlier and no longer named is refused.
  `test/mcp-relay.test.js` configures its relay first; SECURITY.md's outbound channels and the MCP's docs say so.
