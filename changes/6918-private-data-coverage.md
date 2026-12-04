In detail:

- **The private-data scan covers more, and more places (#6918):** a configuration's host and user written as JSON
  (`"host"`, `"tailscaleHost"`, `"user"`… with a value that is no placeholder), a home folder written `~name/`, a macOS
  user's temporary folder (`/var/folders/…`), and, where it runs, the maintainer's own names as salted hashes in
  `config.json`'s `privateData` (`--hash-name` makes them; reported without the name). A pull request's commits are
  scanned by its required check (`--commits origin/main..HEAD`: their lines, messages, authors), and the release, the
  development build, the site and the npm packages of the toolchain and the PIC24 emulator are scanned before they are
  uploaded (`--files`), for what a build may add (a home or temporary folder, this computer's, a private name, a key, a
  token, a password; the addresses and names of the bundled third-party code are their sources' scan's).
