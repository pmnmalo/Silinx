In detail:

- **A port renamed in one device's drawing stays in that device (#11530):** another device with a module of the same name kept its
  module but had its instances, its schematics' pins, its symbol file and its constraints renamed, and no longer compiled. Now only
  what uses the renamed drawing's module follows; a Library module's rename reaches the devices with none of their own.
