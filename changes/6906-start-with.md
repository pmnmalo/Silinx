In short:

- **New Project asks what to start with:** its first page is Start with, three cards: Circuit (no device: a breadboard and
  its supply), Single device (an FPGA, an evaluation board, a processor or a processor board) and Multi-device (several
  devices linked). The example's field is Example; the word mode is gone from New Project.

In detail:

- **Start with (#6906, its phase 2):** New Project's first page (web/js/project-kind-step.js), its cards' names and words
  what a project starts with (core/project-mode.js MODES' `startLabel`, `about`), its Board Type the Device Type, its Start
  from field Example, its summary's Start with line (Circuit, Single device, Multi-device); in Portuguese Começar com,
  Circuito, Dispositivo único, Multidispositivo, Tipo de Dispositivo, Exemplo. The MCP's new_project,
  new_project_from_example and list_examples take `start` (circuit, single, multi; core/project-mode.js STARTS,
  startMode); their `mode` a deprecated alias (board is start single, system start multi), said. Tests: mcp-project-kind
  (start, the alias' warning), the tests' calls with start; UI project-kind-step, new-project-one-page,
  new-project-optimization, system-new-project, design-only, processor-board, processor-examples, projects,
  new-project-example-language, phone-toolbar. Docs: modes, getting-started, examples, features, ai-mcp, systems, README, SYSTEMS.
