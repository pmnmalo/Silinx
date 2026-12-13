In short:

- **Two devices sharing a Library top:** Set or Unset as Top Module on one device's row keeps that row selected, not the
  other device's.

In detail:

- **A device's row of a Library top its own (#8298):** a device whose top is a Library module draws its top's row keyed by
  the device (`<device>:<module>`, as its listings' rows), so the Design pane's selection stays on it after Set or Unset as
  Top Module (before: the two devices' rows had one key, and the first device's was selected).
