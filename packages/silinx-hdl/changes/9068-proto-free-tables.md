In detail:

- **Two front-end tables with no prototype (#9068):** a time literal's units and a streaming concatenation's slice
  types are prototype-free, so a key from the source never reaches `Object.prototype`; `proto-names.test.js` passes again.
