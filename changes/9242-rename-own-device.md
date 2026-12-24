In short:

- **Rename of a module two devices each have:** only the module of the device it is chosen in is renamed; the other
  device's module of the same name, and what uses it, stay as they were.

In detail:

- **Rename Module follows its own device (part of #9242):** with a `counter` in two devices, renaming one also renamed the
  other's module or its instances, its top and its constraints file, so that device no longer built. Now the module's file,
  drawing, symbol, constraints, instances and top are those of its own device; a Library module's, those of the Library and
  of the devices with none of their own by that name. A Library module that uses a name each device has its own of is left
  as it is, with a warning. The MCP's `rename_module` asks whose module (`node`) when several places have one of the name.
