In detail:

- **web-dom's check passes again (#8733):** the Verification Plan dialog's escapes part was held in a variable named
  `esc`, which the check for a module's own HTML escape took for one; renamed.
