// Portuguese strings of a design's link (#2826): Share Project…'s copy (web/js/link-copy.js), its Share: row
// (web/js/share-how.js, #3698) and the opening of a link
// (web/js/link-open.js); merged into the dictionary of i18n.js.
import { t } from './i18n.js';   // (an error's own text, read only inside its pattern's function: no cycle at load time)

export const LINK_PT = {
  // (one action, a copy or live chosen in its window, #3698)
  'Share Project…': 'Partilhar Projeto…', 'Share Module…': 'Partilhar Módulo…', 'Share Project': 'Partilhar Projeto', 'Share Module': 'Partilhar Módulo',
  'Share:': 'Partilhar:', 'A copy': 'Uma cópia', 'A link with the project in it': 'Uma ligação com o projeto lá dentro',
  'Others follow it as you work': 'Os outros seguem-no enquanto trabalha',
  // (A copy in one sentence, of the same length as Live's ways', #4712: web/js/share-how.js)
  'A link that opens the project in Silinx, for slides or a message, with the whole project inside it: no file to host. Whoever opens it gets a copy of every file and its comments, as it is now. Later changes are not in it: share it again to send them.':
    'Uma ligação que abre o projeto no Silinx, para diapositivos ou uma mensagem, com o projeto todo lá dentro: nenhum ficheiro a alojar. Quem a abre recebe uma cópia de cada ficheiro e dos comentários, tal como está. As alterações seguintes não vão: partilhe-o de novo.',
  'This edition of Silinx does not share a project live.': 'Esta edição do Silinx não partilha um projeto em direto.',
  'A Silinx opened from a file has no address that others can open: open Silinx from its site to share a project live.':
    'Um Silinx aberto a partir de um ficheiro não tem um endereço que os outros possam abrir: abra o Silinx a partir do seu sítio para partilhar um projeto em direto.',
  'You are following another\'s project: stop following it to share one live.': 'Está a seguir o projeto de outra pessoa: deixe de o seguir para partilhar um em direto.',
  'A test bench is shared as a copy only.': 'Um test bench só se partilha como cópia.',
  'Copy Link': 'Copiar Ligação', 'Open from a Link': 'Abrir a partir de uma Ligação',
  // Copy Link's short link (#3223)
  'Link:': 'Ligação:',
  'Full link: the project inside it (needs nothing, but long)': 'Ligação completa: o projeto dentro dela (não precisa de nada, mas é longa)',
  'Short link: the project encrypted in a secret gist of your GitHub account': 'Ligação curta: o projeto cifrado num gist secreto da sua conta do GitHub',
  'A short link, about 140 characters: the project encrypted in this browser and saved as a secret gist of your GitHub account when you generate it; only the link opens it. Your links are your gists, which you list and delete on GitHub.':
    'Uma ligação curta, com cerca de 140 carateres: o projeto cifrado neste navegador e guardado num gist secreto da sua conta do GitHub quando a gera; só a ligação o abre. As suas ligações são os seus gists, que lista e apaga no GitHub.',
  'A short link needs your GitHub sign-in: sign in, or choose the full link.': 'Uma ligação curta precisa da sua sessão no GitHub: inicie-a, ou escolha a ligação completa.',
  'A short link needs a GitHub token on the Silinx server (GH_TOKEN): choose the full link, or start the server with one.': 'Uma ligação curta precisa de um token do GitHub no servidor do Silinx (GH_TOKEN): escolha a ligação completa, ou inicie o servidor com um.',
  'Open in:': 'Abrir em:', 'Open the project only': 'Abrir só o projeto', 'Try it': 'Experimentar', 'Simulation': 'Simulação',
  'Keep Mine': 'Manter o Meu', 'Open': 'Abrir', 'Save and Open': 'Guardar e Abrir',
  'Include the current view: the open tabs, the split, the panels': 'Incluir a vista atual: os separadores abertos, a divisão, os painéis',
  'Lab:': 'Laboratório:',
  // a short link's expiry (#3629)
  // Short Links… (#3635)
  'Short Links…': 'Ligações Curtas…', 'Short Links': 'Ligações Curtas', 'Manage short links…': 'Gerir as ligações curtas…',
  'Made in another browser': 'Feita noutro navegador', 'Made': 'Feita', 'Expires': 'Expira', 'Gist': 'Gist',
  'Select or unselect every short link': 'Selecionar ou desmarcar todas as ligações curtas',
  'Delete Selected': 'Apagar as Selecionadas', 'Delete Expired': 'Apagar as Expiradas', 'No short link in your GitHub account.': 'Nenhuma ligação curta na sua conta do GitHub.',
  'Your short links: secret gists of your GitHub account, each the project encrypted. A link this browser made can be copied again; deleting one deletes its gist, and the link no longer opens.':
    'As suas ligações curtas: gists secretos da sua conta do GitHub, cada um com o projeto cifrado. Uma ligação feita neste navegador pode ser copiada de novo; apagar uma apaga o seu gist, e a ligação deixa de abrir.',
  'Expires:': 'Expira:', 'Never': 'Nunca', 'In a week': 'Daqui a uma semana', 'In a month': 'Daqui a um mês', 'In six months': 'Daqui a seis meses', 'In a year': 'Daqui a um ano',
  // a sharing window's QR code (#3637, web/js/link-qr.js)
  // the link hidden (#3995, web/js/link-field.js); every link made by Generate (#4073)
  'Hide': 'Ocultar', 'Generate': 'Gerar', 'Generate View-Only': 'Gerar Só de Leitura', 'Generate Edit Link': 'Gerar Ligação de Edição',   // (#4576, #4613)
  'Generate Full Link': 'Gerar a Ligação Completa', 'Generate Short Link': 'Gerar a Ligação Curta',   // (a copy's, #4615)
  'Show QR Code': 'Mostrar o Código QR', 'QR Code': 'Código QR', 'QR code of the link': 'Código QR da ligação',
};

export const LINK_PT_PATTERNS = [
  // (opening a link or following a shared project: web/js/link-hash.js, #6274; its error's own text translated, the
  // general one last)
  [/^(Open from a link|Follow a shared project): cancelled\.$/, (m, w) => `${w === 'Open from a link' ? 'Abrir a partir de uma ligação' : 'Seguir um projeto partilhado'}: cancelado.`],
  [/^(Open from a link|Follow a shared project): an implementation is running: stop it \(or wait for it to finish\), then open the link again\.$/,
    (m, w) => `${w === 'Open from a link' ? 'Abrir a partir de uma ligação' : 'Seguir um projeto partilhado'}: uma implementação está a correr: pare-a (ou espere que termine) e abra a ligação de novo.`],
  [/^(Open from a link|Follow a shared project): (.+) could not be saved: the link was not opened; your changes are kept\.$/,
    (m, w, f) => `${w === 'Open from a link' ? 'Abrir a partir de uma ligação' : 'Seguir um projeto partilhado'}: não foi possível guardar ${f}: a ligação não foi aberta; as suas alterações ficam.`],
  [/^(Open from a link|Follow a shared project): ([\s\S]+)\.$/, (m, w, e) => `${w === 'Open from a link' ? 'Abrir a partir de uma ligação' : 'Seguir um projeto partilhado'}: ${t(e)}.`],
  [/^Expired (\d{4}-\d\d-\d\d)$/, 'Expirou a $1'], [/^Until (\d{4}-\d\d-\d\d)$/, 'Até $1'],   // (Short Links…, #3635)
  [/^(\d+) short links? of your GitHub account, the newest first; (\d+) expired\.$/, '$1 ligação(ões) curta(s) da sua conta do GitHub, a mais recente primeiro; $2 expirada(s).'],
  [/^(\d+) characters\.$/, '$1 caracteres.'],
  [/^The link is (\d+) characters, too long for a QR code$/, 'A ligação tem $1 caracteres, demasiado longa para um código QR'],   // (#3995)
  // (where a short link is made, #3995)
  [/^Signed in to GitHub as (\S+); the project is in no GitHub repository\.$/, 'Com sessão no GitHub como $1; o projeto não está em nenhum repositório do GitHub.'],
  [/^Signed in to GitHub as (\S+); the project is in the repository (\S+) \(private\)\.$/, 'Com sessão no GitHub como $1; o projeto está no repositório $2 (privado).'],
  [/^Signed in to GitHub as (\S+); the project is in the repository (\S+) \(public\)\.$/, 'Com sessão no GitHub como $1; o projeto está no repositório $2 (público).'],
  [/^Signed in to GitHub as (\S+); the project is in the repository (\S+) \(not seen with this sign-in\)\.$/, 'Com sessão no GitHub como $1; o projeto está no repositório $2 (não visto com esta sessão).'],
  [/^(\d+) characters: some slide tools cut a link longer than (\d+) \(export the project as a \.zip, host it, and link to it with #open=\)\.$/,
    '$1 caracteres: algumas ferramentas de diapositivos cortam uma ligação com mais de $2 (exporte o projeto como .zip, aloje-o e ligue para ele com #open=).'],
  [/^This link opens a project from another site:\n\n(.+)\n\nOpen it\? Its files are copied into a new project of your workspace; nothing runs until you run it\.$/,
    'Esta ligação abre um projeto de outro sítio:\n\n$1\n\nAbri-lo? Os ficheiros são copiados para um novo projeto da sua área de trabalho; nada corre até o mandar correr.'],
  [/^A project named '(.+)' already exists, with changes of its own\.\n\nReplace it with the link's design\? The existing project will be deleted from this browser\. Or open the link's design as a new project, '(.+)', yours kept as it is\.$/,
    'Já existe um projeto chamado \'$1\', com alterações próprias.\n\nSubstituí-lo pelo circuito da ligação? O projeto existente será apagado deste navegador. Ou abrir o circuito da ligação num projeto novo, \'$2\', mantendo o seu como está.'],
  [/^A project named '(.+)' already exists, with changes of its own\.\n\nReplace it with the link's design\? The existing project is moved to the workspace \.trash folder\. Or open the link's design as a new project, '(.+)', yours kept as it is\.$/,
    'Já existe um projeto chamado \'$1\', com alterações próprias.\n\nSubstituí-lo pelo circuito da ligação? O projeto existente é movido para a pasta .trash da área de trabalho. Ou abrir o circuito da ligação num projeto novo, \'$2\', mantendo o seu como está.'],
  [/^This link opens '(.+)'\. Your open documents have changes not saved yet: save them, then open it\?$/,
    'Esta ligação abre \'$1\'. Os seus documentos abertos têm alterações ainda não guardadas: guardá-las e depois abri-la?'],
  [/^Open as (.+)$/, 'Abrir como $1'],
  [/^(\S+) \(the project's\)$/, '$1 (o do projeto)'],   // (a test bench in Copy Link's Module list, #2878)
  [/^'(.+)' is not a test bench of the design\.$/, '\'$1\' não é um test bench do circuito.'],
  [/^'(.+)' is a test bench: a link opens it in the simulation\.$/, '\'$1\' é um test bench: uma ligação abre-o na simulação.'],
  [/^the design has no top module \(give top\)\.$/, 'o circuito não tem módulo de topo.'],   // (after \"Try it: \", i18n-messages.js's, #6273)
  [/^'(.+)' is not a schematic, a state diagram, a Petri net, an ASM chart or a circuit\.$/, '\'$1\' não é um esquemático, um diagrama de estados, uma rede de Petri, um fluxograma ASM nem um circuito.'],
  // (a model's cells with no model: the Board Emulator's, Simulate's and Try it's "Run anyway?", core/model-errors.js, #8135)
  [/^The design has (\d+) elaboration error\(s\)(?:, (\d+) of them instances of cells or entities that have no model \(they would do nothing\))?:\n\n([\s\S]+)\n\nThe results will not match the hardware\. Run anyway\?$/,
    (m, n, k, list) => `O circuito tem ${n} erro(s) de elaboração${k ? `, ${k} deles instâncias de células ou entidades sem modelo (não fariam nada)` : ''}:\n\n${list}\n\nOs resultados não corresponderão ao hardware. Executar mesmo assim?`],
  [/^The design has no module '(.+)'\.$/, 'O circuito não tem o módulo \'$1\'.'],
  [/^The design has no test bench to simulate\.$/, 'O circuito não tem test bench para simular.'],
  [/^the design is too large for a link \((\d+) characters, at most (\d+)\): export it as a \.zip \(Export Project \(\.zip\)…, Silinx\) and link to that$/,
    'o circuito é grande demais para uma ligação ($1 caracteres, no máximo $2): exporte-o como .zip (Exportar Projeto (.zip)…, Silinx) e ligue para esse'],
];
