In short:
- Make Local Copy on a bench chip of a Library module gives the bench its own copy, its chips retargeted.

In detail:
- Make Local Copy on the bench's use of a Library module (a chip of it, its row under the bench; the MCP's make_local_copy, node bench): a copy <module>_bench in the root's src/, its instances in the bench's own files renamed, every chip of the module on the bench retargeted to the copy, the Library keeping its module; one Undo (#7736).
