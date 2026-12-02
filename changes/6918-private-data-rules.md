In detail:

- **The private-data scan finds more (#6918):** an ssh configuration's `HostName` and `User` lines, a dynamic DNS name
  (DuckDNS, No-IP, DynDNS, Synology's, QNAP's), a disk's folder under `/Volumes/`, a secret assigned unquoted
  (`NAME_TOKEN=value`), and, where it runs, this computer's ssh build machine as its `config.json` names it (its host,
  Tailscale host and user, read there and never written in the repository; reported without the value).
