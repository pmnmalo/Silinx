In detail:

- **`runFlow` says the warnings of its front end (#11158):** `io.frontEnd` may return `warnings` (texts, each with its file and line) besides `errors` and `input`; the synthesis writes them in its log and counts them in its report. `spec.checked` leaves them out, for a caller that has said them already.
