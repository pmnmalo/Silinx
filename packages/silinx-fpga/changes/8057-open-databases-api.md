In detail:

- **Apicula's database and a resources tar's file in the Node API (#8057):** `node.js` exports `apyculaDatabase` (a
  Gowin device's Apicula database from nextpnr-himbaechel-gowin's resources) and `tarFind` (a file of a nextpnr
  package's resources' tar, such as Trellis's iodb.json). Silinx's package pins generators read them through the API.
