"""An overlay's folder tried on the stand-in: run.py <folder> <map>. What happened, as JSON."""
import contextlib
import importlib
import io
import json
import sys
from pathlib import Path

folder, name = Path(sys.argv[1]).resolve(), sys.argv[2]
sys.path[:0] = [str(Path(__file__).resolve().parent), str(folder)]
import pynq  # noqa: E402

driver = importlib.import_module(f"{name}_pynq")
overlay, regs = driver.load()
out = {"ips": overlay.ip_dict, "clocks": overlay.clock_dict, "class": type(regs).__name__, "log": list(pynq.LOG),
       "methods": sorted(m for m in dir(regs) if m.startswith(("read_", "write_"))), "errors": {}, "calls": {}}
base = regs.mmio.base
for r, d in overlay.ip_dict[f"{name}_0"]["registers"].items():
    pynq.MEMORY[base + d["address_offset"]] = 0xFFFFFFFF
    if hasattr(regs, f"read_{r}"):
        out["calls"][f"read_{r}"] = getattr(regs, f"read_{r}")()
    if hasattr(regs, f"write_{r}"):
        for v in (True, -1, 1 << 32, 1.5):
            try:
                getattr(regs, f"write_{r}")(v)
                out["errors"].setdefault(r, []).append(None)
            except (ValueError, TypeError) as e:
                out["errors"].setdefault(r, []).append(f"{type(e).__name__}: {e}")
pynq.LOG.clear()
driver.load(download=False)
out["left"] = list(pynq.LOG)
notebook = json.loads((folder / f"{name}.ipynb").read_text())
scope, text = {}, io.StringIO()
with contextlib.redirect_stdout(text):
    for c in notebook["cells"]:
        if c["cell_type"] == "code":
            exec("".join(c["source"]), scope)
out["notebook"] = {"cells": [c["cell_type"] for c in notebook["cells"]], "printed": text.getvalue(), "log": list(pynq.LOG)}
print(json.dumps(out))
