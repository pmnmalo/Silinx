In detail:
- **The lock's silinx-xc16 licence (#8001):** the root package-lock.json records packages/silinx-xc16's licence as its
  package.json says (… AND MIT AND BSD-3-Clause AND BSD-2-Clause); it was behind it, so the next npm install rewrote it into
  an unrelated pull request. test/package-lock-workspaces.test.js checks every workspace package's lock entry against its
  package.json (its name, version, licence, dependencies, bin and engines).
