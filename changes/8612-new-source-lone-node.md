In detail:

- **The MCP's new_source and import_source take a lone device's own id as `node` (#8612):** a project with one device
  refused its id (`node: a multi-device project's node`), though Add Source from that device's row puts the file there.
  Its id now names its folder, as no `node` does; another id is refused naming the bench's: `node: no device 'fpga' on
  the bench (basys2, bench)`.
