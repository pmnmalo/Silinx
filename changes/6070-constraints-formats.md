In detail:

- **The constraints formats in one registry, part 1 (#6070, the architecture audit #5902):** the toolchain's
  `CONSTRAINTS_FORMATS` holds each format's extension, label, pin command, keywords and bus names; the tool descriptors'
  formats, Check Constraints' messages' commands and keywords, and the formats read with nextpnr's bus names are its
  views (core/tool-descriptors.js, core/constraints-check.js, core/constraints-format.js), their outputs the same.
