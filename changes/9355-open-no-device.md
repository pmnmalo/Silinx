In detail:

- **A project whose bench is missing or cannot be read opens whole (#9355):** with no `device` in its `silinx.json`
  (format 5 or later), its opening stopped at the console's line ("Cannot read properties of undefined (reading 'part')"):
  an import's warnings, the trust notice and its Trust Project button were never shown. It opens saying that it has no
  device on its bench.
