In detail:

- **String parameters and returns (#8812):** elab-call.js's bindCall wraps an argument for a `string` parameter in
  `stringOf`, and elab-stmt.js wraps a `string` function's return value the same way, instead of fitting a vector to a
  string's width of 0.
