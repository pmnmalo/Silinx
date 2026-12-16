In detail:

- **The local server's Host check on every request (#8717):** bound to loopback, the server refuses a request whose Host
  is not local on the page's files and the downloads on first use (`/vendor/…`) too, not on the API only: a site rebinding
  its name to 127.0.0.1 no longer makes it download the pinned packages.
- **The requests that need no token read 1 KB (#8719):** `POST /api/token` and `GET /api/proof` parse a body of 1 KB at
  most (a 413), not 20 MB.
- **Loopback is an IP address or localhost (#8720):** `serve --host 127.evil.example` (a name that only starts with
  `127.`) is no longer taken for a loopback address: it needs `--tls-cert` or `--insecure-http` as any other.
