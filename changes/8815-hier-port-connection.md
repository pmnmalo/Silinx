In detail:

- **A port connected to another instance's hierarchical name, `.clk(dut.clk)` (#8815):** it reads the instance's port again, as before #8804. Since #8804 it declared an implicit net `dut` that hid the instance, so the ILA capture's wrapper failed.
