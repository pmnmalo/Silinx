In detail:

- **A dotted name's prefix tried as a value declares no implicit net (#8815):** `svMethod` binds it with `implicitNets` off. `.clk(dut.clk)` no longer declares a net `dut` that hides the instance.
