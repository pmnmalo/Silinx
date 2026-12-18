In detail:

- **The package's repository on github.com (#8921):** package.json's `repository.url`, the README's links and
  build/SOURCES.md named a mirror's host in place of github.com, and npm's provenance check refuses a package whose
  repository is not the one its workflow ran in (E422, as @silinx/msp430-gcc's publishing was refused). They now name
  https://github.com/pmnmalo/Silinx. Test: package-repository (every package's repository as provenance expects it).
