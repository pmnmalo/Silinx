In short:

- **Several devices:** the stimuli drawn in SSim on a device's module are its own. Drawing those of one device's `gate` no
  longer replaces those of another device's `gate`.

In detail:

- **The stimuli drawn on a module are its device's (#11308):** with several devices, or two places with a module of one name,
  silinx.json keeps them as `<device>/<module>` (`bench/`, `lib/` for the bench's and the Library's), not by the name alone. A
  project of before is read as it is. A module renamed, moved or duplicated, a device renamed or its folder deleted, in the
  interface and by the MCP's tools, act on that module's own alone.
