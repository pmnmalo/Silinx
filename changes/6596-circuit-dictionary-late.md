In detail:

- **The start-up within its budget again (#6596):** the circuit editor's Portuguese dictionary (web/js/i18n-circuit.js,
  87 KiB) is loaded after start-up with the other late dictionaries (#6274), and merged where it was among the editors'
  (its labels but those translated before its turn, its patterns in their place): the Portuguese dictionary is the same
  string for string and pattern for pattern. The eager bundle goes from 3801 KiB to 3714 KiB, under its 3800 KiB.
