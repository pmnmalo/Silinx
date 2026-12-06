In short:
- The RP2040's firmware (MicroPython, CircuitPython, its boot ROM), downloaded on its first use, is tried again when the server asks to wait (too many requests, or a server error), not refused at once.

In detail:
- The RP2040 node's firmware download tried again when refused for a while (#7461): HTTP 429 or 5xx, after its Retry-After's seconds (at most 30) or 2 s, then 4 s, three tries in all; a 404 or no network said at once, as before. A CI job's bootrom download from GitHub's raw files answered 429 and failed its test.
