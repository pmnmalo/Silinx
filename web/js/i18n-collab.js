// Portuguese strings of a shared project (#3181): Share Project…'s live sharing (web/js/collab-share.js), following one
// (web/js/collab-follow.js), who is in it (web/js/collab-presence.js), the follower's notice (web/js/collab-state.js),
// a room the owner's page hosts (web/js/collab-host.js) and its meeting point (web/js/collab-meet.js);
// merged into the dictionary of i18n.js. (The console's lines are not translated, as every tool's output.)
export const COLLAB_PT = {
  'Share': 'Partilhar',
  'Follow a Shared Project': 'Seguir um Projeto Partilhado', 'Follow': 'Seguir',
  // (a shared project's link given to a running Silinx with changes not saved yet, web/js/link-hash.js, #3531)
  'This link follows a project someone shares. Your open documents have changes not saved yet: save them, then follow it?':
    'Esta ligação segue um projeto que alguém partilha. Os seus documentos abertos têm alterações ainda não guardadas: guardá-las e depois segui-lo?',
  'Save and Follow': 'Guardar e Seguir',
  'Stop Sharing': 'Parar de Partilhar', 'Stop Following': 'Deixar de Seguir', 'Sharing': 'A partilhar',
  // (following ended, #4198: web/js/collab-leave.js)
  'Keep a Copy': 'Guardar uma Cópia', 'Close Without Keeping': 'Fechar sem Guardar',
  'You changed this project, which is no longer shared, and it is saved nowhere. Keep a copy of it as a project of yours?':
    'Alterou este projeto, que já não é partilhado, e não está guardado em lado nenhum. Guardar uma cópia dele como um projeto seu?',
  'Not shared any more': 'Já não partilhado', 'Shared project': 'Projeto partilhado',
  'Shared project: who is in it, and its commands': 'Projeto partilhado: quem está nele, e os seus comandos',
  'Your name, as they see it:': 'O seu nome, como o veem:', 'you': 'você', 'owner': 'dono', 'follower': 'seguidor', 'viewer': 'espectador',
  // (each way of sharing in one sentence, of the same length, #4712: web/js/share-how.js)
  'Others follow the project live, read only: its files and drawings as they change, and what you do. They connect through this Silinx server, with nothing to set up. Anyone who can reach this server and has the link can follow it as you work.':
    'Outros seguem o projeto em direto, só de leitura: os ficheiros e desenhos à medida que mudam, e o que faz. Ligam-se através deste servidor Silinx, sem nada a configurar. Quem consegue chegar a este servidor e tem a ligação pode segui-lo enquanto trabalha.',
  'Others follow the project live, read only: its files and drawings as they change, and what you do. They connect straight to your browser through the public meeting point, with no setup. Some school and office networks block these connections.':
    'Outros seguem o projeto em direto, só de leitura: os ficheiros e desenhos à medida que mudam, e o que faz. Ligam-se diretamente ao seu navegador pelo ponto de encontro público, sem configuração. Algumas redes de escolas e empresas bloqueiam estas ligações.',
  'Others follow the project live, read only: its files and drawings as they change, and what you do. They meet you at your own relay on Cloudflare, set up once in the Collaboration tab. It works on any network, schools included, on the free plan.':
    'Outros seguem o projeto em direto, só de leitura: os ficheiros e desenhos à medida que mudam, e o que faz. Encontram-no num retransmissor seu no Cloudflare, configurado uma vez no separador Colaboração. Funciona em qualquer rede, escolas incluídas, no plano gratuito.',
  'This link follows a project someone shares: you see its files and drawings as they change, read only, and what its owner does (their documents, views, simulations, Try it and runs).':
    'Esta ligação segue um projeto que alguém partilha: vê os ficheiros e os desenhos à medida que mudam, só de leitura, e o que o seu dono faz (os seus documentos, vistas, simulações, o Experimentar e processos).',
  // (editors, #3182: web/js/collab-share.js)
  'Show Sharing Link…': 'Mostrar a Ligação de Partilha…', 'Renew Editor Link': 'Renovar a Ligação de Editor', 'Sharing Link': 'Ligação de Partilha', 'editor': 'editor',   // (#4851)
  // (and every drawing: state diagrams, truth tables, ASM charts, Petri nets, schematics, #3183)
  'Anyone with the editors\' link edits its text files and drawings with you, live.':
    'Quem tiver a ligação de editores edita os ficheiros de texto e os desenhos consigo, em direto.',
  // (a room the owner's page hosts, #3227: web/js/collab-host.js)
  'https://silinx-relay.<you>.workers.dev': 'https://silinx-relay.<o-seu-nome>.workers.dev',
  // (a relay of one's own on Cloudflare, #4574: web/js/relay-setup.js, the Collaboration tab's box)
  'Cloudflare Relay': 'Retransmissor Cloudflare', 'Cloudflare relay:': 'Retransmissor Cloudflare:',
  'No Cloudflare relay: your followers find you at the public meeting point.': 'Sem retransmissor Cloudflare: quem o segue encontra-o no ponto de encontro público.',
  'Set Up a Cloudflare Relay…': 'Configurar um Retransmissor Cloudflare…', 'Set Up a Cloudflare Relay': 'Configurar um Retransmissor Cloudflare',
  'Check Cloudflare Relay': 'Verificar o Retransmissor Cloudflare', 'Change Cloudflare Relay…': 'Mudar o Retransmissor Cloudflare…', 'Forget Cloudflare Relay': 'Esquecer o Retransmissor Cloudflare',
  'A relay of your own, on Cloudflare\'s free plan: your followers find you there, and connect through it when they cannot connect to you directly.':
    'Um retransmissor seu, no plano gratuito do Cloudflare: quem o segue encontra-o lá, e liga-se através dele quando não se consegue ligar diretamente a si.',
  '1. Its key, made here: copy it and keep it somewhere safe.': '1. A sua chave, feita aqui: copie-a e guarde-a num lugar seguro.',
  '2. Deploy it: sign in to Cloudflare (or sign up, free) and give the key when it asks for RELAY_KEY.':
    '2. Instale-o: entre no Cloudflare (ou registe-se, é gratuito) e dê a chave quando lhe pedir RELAY_KEY.',
  'Deploy to Cloudflare': 'Instalar no Cloudflare', '3. Its address, which Cloudflare shows at the end:': '3. O seu endereço, que o Cloudflare mostra no fim:',
  'New Key': 'Nova Chave', 'Check and Save': 'Verificar e Guardar',
  // (#4737: the relay kept as the GitHub sign-in)
  'Remember the relay in this browser (kept after this tab closes, where every page of this site\'s address can read its key)':
    'Lembrar o retransmissor neste navegador (guardado depois de fechar este separador, onde todas as páginas do endereço deste sítio podem ler a sua chave)',
  'A Silinx opened from a file keeps the relay in this tab only: every page opened from the disk can read what this browser keeps for files.':
    'Um Silinx aberto de um ficheiro guarda o retransmissor só neste separador: todas as páginas abertas do disco podem ler o que este navegador guarda para ficheiros.',
  // (Cloudflare's screens, step by step, #4630; Cloudflare's own labels kept as Cloudflare shows them)
  'Cloudflare\'s screens, step by step': 'Os ecrãs do Cloudflare, passo a passo',
  'Deploy to Cloudflare opens Cloudflare\'s "Set up your application" page in a new tab: sign in, or create a free account.':
    'Instalar no Cloudflare abre a página "Set up your application" do Cloudflare num separador novo: entre, ou crie uma conta gratuita.',
  'Git account: choose your GitHub account, or New GitHub connection (GitLab works too). An account already connected needs nothing more. The first time, GitHub asks to install Cloudflare\'s app: if Only select repositories does not let Cloudflare create the new repository, give it All repositories, and narrow it afterwards in GitHub\'s Settings ▸ Applications.':
    'Conta Git: escolha a sua conta do GitHub, ou New GitHub connection (o GitLab também serve). Uma conta já ligada não precisa de mais nada. Da primeira vez, o GitHub pede para instalar a aplicação do Cloudflare: se Only select repositories não deixar o Cloudflare criar o repositório novo, dê-lhe All repositories, e restrinja-a depois em Settings ▸ Applications do GitHub.',
  'Tick Create private Git repository: Cloudflare makes your copy of the relay there. The key is a secret of Cloudflare\'s, not in the repository.':
    'Marque Create private Git repository: o Cloudflare faz lá a sua cópia do retransmissor. A chave é um segredo do Cloudflare, não está no repositório.',
  'Project name: leave silinx-relay. Your relay\'s address will be https://silinx-relay.<your subdomain>.workers.dev.':
    'Project name: deixe silinx-relay. O endereço do seu retransmissor será https://silinx-relay.<o seu subdomínio>.workers.dev.',
  'RELAY_KEY: paste the key copied in step 1.': 'RELAY_KEY: cole a chave copiada no passo 1.',
  'ORIGINS: leave https://pmnmalo.github.io, the Silinx site. To use the relay from Silinx\'s local server too, add it after a space: https://pmnmalo.github.io http://127.0.0.1:8642.':
    'ORIGINS: deixe https://pmnmalo.github.io, o sítio do Silinx. Para usar o retransmissor também a partir do servidor local do Silinx, acrescente-o depois de um espaço: https://pmnmalo.github.io http://127.0.0.1:8642.',
  'Build command empty, Deploy command npm run deploy, preview builds off: leave them as they are.':
    'Build command vazio, Deploy command npm run deploy, builds de pré-visualização desligados: deixe-os como estão.',
  'Click Deploy. Cloudflare sets up the repository, then builds the relay (Initializing, Cloning, Installing, Deploying): about 2 to 3 minutes. Wait for "Success! Build completed."':
    'Carregue em Deploy. O Cloudflare prepara o repositório e depois constrói o retransmissor (Initializing, Cloning, Installing, Deploying): cerca de 2 a 3 minutos. Espere por "Success! Build completed."',
  'The address: in the build log, under "Deployed silinx-relay triggers", or the Worker\'s Overview ▸ Domains & Routes. Paste it below and click Check and Save.':
    'O endereço: no registo da construção, em "Deployed silinx-relay triggers", ou em Overview ▸ Domains & Routes do Worker. Cole-o abaixo e carregue em Verificar e Guardar.',
  'Use the Deploy to Cloudflare button: Cloudflare\'s Create ▸ Import a repository only lists the repositories you already have. Your copy does not follow Silinx\'s: to update the relay, push the relay\'s new files to your repository, and Cloudflare deploys it again.':
    'Use o botão Instalar no Cloudflare: Create ▸ Import a repository do Cloudflare só lista os repositórios que já tem. A sua cópia não segue a do Silinx: para atualizar o retransmissor, envie (push) os novos ficheiros do retransmissor para o seu repositório, e o Cloudflare instala-o de novo.',
  // (Show Sharing Link…, #4851: web/js/collab-users.js)
  'Role:': 'Papel:', 'Viewer': 'Espectador', 'Editor': 'Editor',
  'The links of this share: give each user the link of their role; they open it in Silinx.': 'As ligações desta partilha: dê a cada utilizador a ligação do seu papel; abre-a no Silinx.',
  'An editor edits its text files and drawings with you, live. Give this link only to whom you trust with them.':
    'Um editor edita os ficheiros de texto e os desenhos consigo, em direto. Dê esta ligação só a quem lhos confia.',
  'A viewer follows the project live, read only: its files and drawings, and what you do (your documents and cursor, your views, simulations, Try it and runs).':
    'Um espectador segue o projeto em direto, só de leitura: os ficheiros e os desenhos, e o que faz (os seus documentos e o cursor, as vistas, as simulações, o Experimentar e os processos).',
  'This page hosts it: its followers find it when they open the link.': 'Esta página aloja-o: os seguidores encontram-na ao abrir a ligação.',
  // (the live window, #3996: the name on it, Start Sharing)
  'Start Sharing': 'Começar a Partilhar', 'Your name first: the others see it.': 'O seu nome primeiro: os outros veem-no.',
  // (the meeting point, #3227: web/js/collab-meet.js)
  'Connect to the Owner': 'Ligar ao Dono', 'Looking for the owner at the meeting point…': 'A procurar o dono no ponto de encontro…',
  // (Share Project… ▸ Live's two ways, #4634: web/js/share-via.js)
  'Others follow it as you work, on any network': 'Os outros seguem-no enquanto trabalha, em qualquer rede', 'Others follow it as you work, with no setup': 'Os outros seguem-no enquanto trabalha, sem configuração',
  'Live via your Cloudflare relay': 'Em direto pelo seu retransmissor Cloudflare', 'Live peer to peer (no relay)': 'Em direto ponto a ponto (sem retransmissor)',
  'No Cloudflare relay is set up yet: set one up first, here or in the Collaboration tab ▸ Cloudflare Relay.':
    'Ainda não há nenhum retransmissor Cloudflare configurado: configure um primeiro, aqui ou no separador Colaboração ▸ Retransmissor Cloudflare.',
  'Your relay:': 'O seu retransmissor:', 'Change…': 'Alterar…',
  // (the Collaboration tab's Sharing box while sharing, #4643: its mode, each follower's path, a long list folded)
  'Live peer to peer': 'Em direto ponto a ponto', 'Live via the Silinx server\'s relay': 'Em direto pelo retransmissor do servidor Silinx',
  'P2P': 'P2P', 'Relay': 'Retransmissor', 'Show fewer': 'Mostrar menos',
  'Peer to peer: directly between your browsers': 'Ponto a ponto: diretamente entre os vossos navegadores',
  'Through your Cloudflare relay: no direct path; counts against its free plan': 'Através do seu retransmissor Cloudflare: sem caminho direto; conta para o seu plano gratuito',
  'Through the Silinx server\'s relay': 'Através do retransmissor do servidor Silinx',
  'Role': 'Papel', 'This share has no editors\' link: share it again to let editors in': 'Esta partilha não tem ligação de editores: partilhe-a de novo para deixar entrar editores',
  // (a class followed, #9238: web/js/collab-class-page.js, web/js/collab-class-dialogs.js, core/collab-class-view.js)
  'Silinx · Class': 'Silinx · Turma', 'Follow a Class…': 'Seguir uma Turma…', 'Follow a Class': 'Seguir uma Turma',
  'Follow a class: it opens in a tab of its own: Follow a Class… in the Collaboration tab.': 'Seguir uma turma: abre num separador próprio: Seguir uma Turma… no separador Colaboração.',
  'Add Links…': 'Adicionar Ligações…', 'Add Links': 'Adicionar Ligações', 'Open List…': 'Abrir Lista…', 'Save List…': 'Guardar Lista…',
  'Follow the students whose links you paste': 'Seguir os alunos cujas ligações colar',
  'Follow the students of a text file, one a line with their link': 'Seguir os alunos de um ficheiro de texto, um por linha com a sua ligação',
  'Save the students and their links to a text file': 'Guardar os alunos e as suas ligações num ficheiro de texto',
  'Sort:': 'Ordenar:', 'Sort': 'Ordenar', 'Needs a look': 'A precisar de atenção', 'Last activity': 'Última atividade',
  'File open': 'Ficheiro aberto', 'Last run': 'Última execução', 'In it': 'Presentes', 'Commands': 'Comandos',
  'Open the project in a tab of its own, read only': 'Abrir o projeto num separador próprio, só de leitura',
  'Try Again': 'Tentar de Novo', 'New Link…': 'Nova Ligação…', 'New Link': 'Nova Ligação',
  'The students, one a line: their link and, if you like, a name:': 'Os alunos, um por linha: a sua ligação e, se quiser, um nome:',
  'Group 1, https://…/#view=…': 'Grupo 1, https://…/#view=…',
  'The link to follow their project:': 'A ligação para seguir o seu projeto:',
  'waiting to join': 'à espera de entrar', 'joining…': 'a entrar…', 'reconnecting…': 'a religar…', 'connection lost': 'ligação perdida',
  'not reached': 'não alcançado', 'not shared any more': 'já não partilhado', 'cannot be followed': 'não pode ser seguido',
  'just now': 'agora mesmo', 'Edited the project': 'Alterou o projeto', 'Ran a process': 'Executou um processo', 'Moved to another place': 'Passou para outro sítio',
  // (why a student's project is not followed: core/collab-class.js)
  'this shared project is no longer shared (its owner stopped sharing it)': 'este projeto partilhado já não é partilhado (o dono deixou de o partilhar)',
  'the owner\'s connection was lost': 'a ligação do dono perdeu-se', 'the owner stopped sharing': 'o dono deixou de partilhar',
  'the Silinx server stopped': 'o servidor Silinx parou', 'the project did not arrive': 'o projeto não chegou',
  'the connection to the relay ended': 'a ligação ao retransmissor terminou',
  'the owner was not found at the meeting point': 'o dono não foi encontrado no ponto de encontro',
  'the owner was not found at the relay\'s meeting point (is the project still shared?)': 'o dono não foi encontrado no ponto de encontro do retransmissor (o projeto ainda é partilhado?)',
  'a message that the link\'s key does not open': 'uma mensagem que a chave da ligação não abre',
  'this shared project needs a newer Silinx: load the page again': 'este projeto partilhado precisa de um Silinx mais recente: carregue a página de novo',
};

export const COLLAB_PT_PATTERNS = [
  // (a class followed, #9238)
  [/^(\d+) \+ you$/, '$1 + você'], [/^(\d+) s ago$/, 'há $1 s'], [/^(\d+) min ago$/, 'há $1 min'], [/^(\d+) h ago$/, 'há $1 h'], [/^Edited (.+)$/, 'Alterou $1'],
  [/^(\d+) (connected|connecting|away|not shared|failed)$/, (_, n, what) => `${n} ${{ connected: 'ligado(s)', connecting: 'a ligar', away: 'ausente(s)', 'not shared': 'sem partilha', failed: 'com erro' }[what]}`],
  [/^You follow (\d+) student\(s\), read only\. Each sees your name among who is in their project, and nothing of the others\.$/,
    'Segue $1 aluno(s), só de leitura. Cada um vê o seu nome entre quem está no seu projeto, e nada dos outros.'],
  // (the folder behind the editors, #12152)
  [/^Sharing "(.+)": writing your editors' last changes in the project's folder…$/, 'Partilha de "$1": a escrever as últimas alterações dos seus editores na pasta do projeto…'],
  [/^Sharing "(.+)": your editors' last changes are not in the project's folder yet: keep this page open until this console says that they are\.$/, 'Partilha de "$1": as últimas alterações dos seus editores ainda não estão na pasta do projeto: mantenha esta página aberta até esta consola dizer que estão.'],
  [/^Sharing "(.+)": all your editors' changes are in the project's folder\.$/, 'Partilha de "$1": todas as alterações dos seus editores estão na pasta do projeto.'],
  [/^Sharing "(.+)": your editors' last changes of (.+) are not in the project's folder: the Silinx server is not running\. Your editors have them while their pages are open \(Keep a Copy\)\.$/, 'Partilha de "$1": as últimas alterações dos seus editores em $2 não estão na pasta do projeto: o servidor Silinx não está a correr. Os seus editores têm-nas enquanto as páginas deles estiverem abertas (Guardar uma Cópia).'],
  [/^Sharing "(.+)": your editors' last changes of (.+) may not be in the project's folder: the Silinx server does not answer\. Your editors have them while their pages are open \(Keep a Copy\)\.$/, 'Partilha de "$1": as últimas alterações dos seus editores em $2 podem não estar na pasta do projeto: o servidor Silinx não responde. Os seus editores têm-nas enquanto as páginas deles estiverem abertas (Guardar uma Cópia).'],
  [/^(\d+) more…$/, 'Mais $1…'],   // (the Collaboration tab's participants folded, #4643)
  [/^Read-only, following (.+)'s project$/, 'Só de leitura, a seguir o projeto de $1'],
  [/^Sharing \((\d+)\)$/, 'A partilhar ($1)'],
  [/^Through the relay at (.+)\.$/, 'Através do retransmissor em $1.'],
  // (#4742: a link's relay neither this Silinx's nor this browser's)
  [/^Through an unknown relay at (.+): it is neither yours nor this Silinx's\. Whoever runs it sees your IP address and the name you give here \(not the project, which is encrypted\)\.$/,
    'Através de um retransmissor desconhecido em $1: não é seu nem deste Silinx. Quem o gere vê o seu endereço IP e o nome que der aqui (não o projeto, que é cifrado).'],
  [/^I know who runs the relay at (.+): follow through it$/, 'Sei quem gere o retransmissor em $1: seguir através dele'],
  // (the public servers a hosted room's follower reaches, #3361: web/js/collab-meet.js publicServers)
  [/^This page connects to public servers, which see your IP address: (?:the WebTorrent trackers (.+) \(to find its owner\)(?: and )?)?(?:the STUN servers? (.+))?\.$/,
    (_, t, s) => `Esta página liga-se a servidores públicos, que veem o seu endereço IP: ${[t ? `os rastreadores WebTorrent ${t} (para encontrar o dono)` : null,
      s ? (s.includes(',') ? `os servidores STUN ${s}` : `o servidor STUN ${s}`) : null].filter(Boolean).join(' e ')}.`],
  [/^Anyone with this link follows "(.+)" live, read only, as long as you share it\.$/, 'Quem tiver esta ligação segue "$1" em direto, só de leitura, enquanto o partilhar.'],
  [/^Anyone with this link follows "(.+)" live, read only, opening it on (\S+), as long as you share it\.$/, 'Quem tiver esta ligação segue "$1" em direto, só de leitura, aberto em $2, enquanto o partilhar.'],   // (#3631)
  // (the presence's button: the owner's name)
  [/^Following ([^."():]+)$/, 'A seguir $1'],
  [/^Follow ([^."():]+)$/, 'Seguir $1'],
  [/^Reconnecting to ([^."():]+)…$/, 'A religar a $1…'],   // (#3835)
  [/^Reconnecting…$/, 'A religar…'],   // (#3835: the owner's)
  // (a participant's role, #3997: the owner's Sharing menu)
  [/^Make (.+) an Editor$/, 'Tornar $1 Editor'], [/^Make (.+) a Viewer$/, 'Tornar $1 Espectador'],
];
