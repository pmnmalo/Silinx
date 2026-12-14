In detail:

- **A bench FPGA's Try it from its row's menu names the Try it Properties' model (#8453, after #8444):** with no model
  asked (the model rows of its Processes gone), `web/js/try-it.js` tryNode takes the device's model from the Try it
  Properties and says it ("Try it: fpga on its board, its Post-Synthesis model"), as the removed row did. The UI test
  of "Run anyway?" (`test/ui/try-run-anyway.test.js`) chooses the model in Try it Properties… and runs the row's Try
  it, instead of double-clicking a row that no longer exists.
