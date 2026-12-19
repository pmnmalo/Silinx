In detail:

- **package-lock.json's root entry as package.json (#8930):** its `engines` (Node.js `^22.22.3 || >=24.15.0`) written in
  the lock, which npm otherwise added to the next unrelated pull request; a unit test checks the lock's root name, version
  and engines against package.json.
