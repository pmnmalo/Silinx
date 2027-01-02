// Portuguese of the messages on the types of VHDL's expressions (#9697, core/vhdl-types-messages.js): a message is what is
// wrong, then ': ' and how to correct it, each looked up here; the design's own names and the VHDL stay as they are. Of
// web/js/i18n-hdl.js's dictionary (a diagnostic's text only). test/vhdl-types-messages.test.js goes through every one.

// "a std_logic_vector", "an unsigned or signed", "a character literal"
const KINDS = { 'character literal': 'literal de carácter', 'string literal': 'literal de texto', aggregate: 'agregado' };
const kind = s => `um ${KINDS[s.replace(/^an? /, '')] ?? s.replace(/^an? /, '').replaceAll(' or ', ' ou ')}`;
const count = (n, unit) => `${n} ${unit === 'bit' ? 'bit' : 'elemento'}${n === '1' ? '' : 's'}`;
const subject = s => (s === 'this' ? 'isto' : s);

const FIXES = [
  [/^write '0' or '1', with the quotes$/, "escreva '0' ou '1', com as plicas"],
  [/^write '0' or '1', with single quotes$/, "escreva '0' ou '1', com plicas"],
  [/^write (.+), with the width wanted$/, 'escreva $1, com a largura pretendida'],
  [/^write (.+)$/, 'escreva $1'],
  [/^convert it, as in (.+)$/, 'converta, como em $1'],
  [/^convert it to a type that has it$/, 'converta para um tipo que o tenha'],
  [/^convert it to a vector first, as in (.+)$/, 'converta-o primeiro para um vetor, como em $1'],
  [/^leave the index out$/, 'tire o índice'],
  [/^convert it$/, 'converta-o'],
  [/^convert one to the other's type, as in (.+)$/, 'converta um para o tipo do outro, como em $1'],
  [/^convert one of them to the type of the other$/, 'converta um deles para o tipo do outro'],
  [/^compare it, as in (.+)$/, 'compare-o, como em $1'],
  [/^compare it with a value$/, 'compare-o com um valor'],
  [/^compare a signal with it$/, 'compare um sinal com ele'],
  [/^compare the std_logic with '1' or '0'$/, "compare o std_logic com '1' ou '0'"],
  [/^compare the (std_logic|vector), as in (.+)$/, (m, w, x) => `compare o ${w === 'vector' ? 'vetor' : w}, como em ${x}`],
  [/^a number goes in a text as (\S+), in a vector as (.+)$/, 'um número entra num texto como $1, num vetor como $2'],
  [/^both sides are of one array type, or its elements$/, 'os dois lados são do mesmo tipo de array, ou elementos dele'],
  [/^a std_logic is '0' or '1', with the quotes$/, "um std_logic é '0' ou '1', com as plicas"],
  [/^a boolean is a condition by itself, with no comparison$/, 'um boolean já é uma condição, sem comparação'],
  [/^a boolean is a condition by itself: (.+), or not (.+)$/, 'um boolean já é uma condição: $1, ou not $2'],
  [/^it is for std_logic, vectors and booleans; a number is compared first, as in (.+)$/, 'é para std_logic, vetores e booleans; um número compara-se primeiro, como em $1'],
  [/^add use (\S+), whose '0' and '1' these are$/, "acrescente use $1, de que são estes '0' e '1'"],
  [/^its characters are (.+) and '-'$/, "os seus caracteres são $1 e '-'"],
  [/^an aggregate, (.+), is an array's$/, 'um agregado, $1, é de um array'],
  [/^take one of its bits, as in (.+)$/, 'tire um dos seus bits, como em $1'],
  [/^a vector is written with double quotes, (.+)$/, 'um vetor escreve-se com aspas, $1'],
];
const fix = (s) => { for (const [re, rep] of FIXES) if (re.test(s)) return s.replace(re, rep); return null; };

const A = String.raw`(an? [^:]+?)`;
// what is wrong, up to its ': ' (the last group: how to correct it)
const WRONG = [
  [new RegExp(`^A condition is a boolean, and (.+) is ${A}: (.+)$`), (e, k) => `Uma condição é um boolean, e ${subject(e)} é ${kind(k)}`],
  [new RegExp(`^Only an array takes an index, and (.+) is ${A}: (.+)$`), (e, k) => `Só um array aceita um índice, e ${subject(e)} é ${kind(k)}`],
  [new RegExp(`^No '(\\S+)' takes ${A} and ${A}: (.+)$`), (o, l, r) => `Nenhum '${o}' aceita ${kind(l)} e ${kind(r)}`],
  [new RegExp(`^No '(\\S+)' takes ${A}: (.+)$`), (o, l) => `Nenhum '${o}' aceita ${kind(l)}`],
  [new RegExp(`^(\\S+)\\(…\\) does not convert ${A}: (.+)$`), (t, k) => `${t}(…) não converte ${kind(k)}`],
];
// where a type is wanted: "Port a of sub is" a std_logic_vector, and u is an unsigned: …
const PLACES = [
  [/^Port (\S+) of (\S+) is$/, 'O porto $1 de $2 é'], [/^Generic (\S+) of (\S+) is$/, 'O genérico $1 de $2 é'],
  [/^The case is on$/, 'O case é sobre'], [/^An index here is$/, 'Um índice aqui é'], [/^An element of (\S+) is$/, 'Um elemento de $1 é'],
  [/^The function returns$/, 'A função devolve'], [/^What is wanted here is$/, 'O que se espera aqui é'], [/^(.+) takes$/, '$1 aceita'], [/^(.+) is$/, '$1 é'],
];
const WANTED = new RegExp(`^(.+? (?:is|takes|returns|on)) ${A}( here)?, and (.+?) is ${A}: (.+)$`);

const WHOLE = [
  [/^This is a call of (.+?)(?:, declared at (?:(\S.*?) )?line (\d+)|, of an IEEE package), and Silinx would call (.+?), declared at (?:(\S.*?) )?line (\d+): give (one of them|the design's) another name$/,
    (m, a, af, an, b, bf, bn, w) => { const at = (f, n) => `, declarada na linha ${n}${f ? ` de ${f}` : ''}`; return `Isto é uma chamada de ${a}${an ? at(af, an) : ', de um pacote do IEEE'}, e o Silinx chamaria ${b}${at(bf, bn)}: dê outro nome ${w === 'one of them' ? 'a uma delas' : 'à do projeto'}`; }],
  [/^The design's operator "(\S+)", declared at (?:(\S.*) )?line (\d+), is not called: Silinx would use VHDL's own\. Declare it as a function with a name, and call that$/, (m, o, f, n) => `O operador "${o}" do projeto, declarado na linha ${n}${f ? ` de ${f}` : ''}, não é chamado: o Silinx usaria o do VHDL. Declare-o como uma função com nome, e chame-a`],
  [/^'(\w+)' and '(\w+)' have the same precedence in VHDL: put brackets, as in (.+)$/, "'$1' e '$2' têm a mesma precedência em VHDL: use parênteses, como em $3"],
  [/^'(\w+)' does not chain in VHDL: put brackets, as in (.+)$/, "'$1' não se encadeia em VHDL: use parênteses, como em $2"],
  [/^No (\S+) takes one argument: see their number and their names in its declaration$/, 'Nenhum $1 aceita um só argumento: veja o seu número e os seus nomes na declaração'],
  [/^No (\S+) takes these (\d+) arguments: see their number and their names in its declaration$/, 'Nenhum $1 aceita estes $2 argumentos: veja o seu número e os seus nomes na declaração'],
  [/^(\S+)\(…\) does not convert (a string literal|an aggregate): write (.+), with an apostrophe$/, (m, t, k, x) => `${t}(…) não converte ${kind(k)}: escreva ${x}, com um apóstrofo`],
  [/^A choice is a constant value, and (.+) is a (signal|variable|loop's parameter): compare it with an if, as in (.+)$/,
    (m, w, k, x) => `Uma escolha é um valor constante, e ${w} é ${{ signal: 'um sinal', variable: 'uma variável' }[k] || 'o parâmetro de um ciclo'}: compare com um if, como em ${x}`],
  [/^The case does not cover (.+): add a choice for each value, or when others$/, (m, what) => `O case não cobre ${what.replace(/^(\d+) values of its expression/, '$1 valores da sua expressão').replace(/^every value of its expression/, 'todos os valores da sua expressão')
    .replace(/(^|, nor )the values of std_logic other than '0' and '1'$/, (x, nor) => `${nor ? ', nem ' : ''}os valores de std_logic que não são '0' nem '1'`)}: acrescente uma escolha para cada valor, ou when others`],
  [/^ISE's XST loses the assignment of a with … select when a choice is neither a literal nor a constant with a literal(?:, as (.+))?: write one of the two$/,
    (m, w) => `O XST do ISE perde a atribuição de um with … select quando uma escolha não é um literal nem uma constante com um literal${w ? `, como ${w}` : ''}: escreva um dos dois`],
  [/^ISE's XST stops at a choice with a constant whose value is in the package's body, (.+): write a literal, or give the constant its literal in the package$/,
    (m, w) => `O XST do ISE para numa escolha com uma constante cujo valor está no corpo do package, ${w}: escreva um literal, ou dê à constante o seu literal no package`],
  [/^Choice (.+) is not in the range (\S+ \w+ \S+) of (.+): an aggregate with others takes the indexes of its target$/,
    (m, c, r, w) => `A escolha ${c} não está na gama ${r} ${w === 'its target' ? 'do seu destino' : `de ${w}`}: um agregado com others usa os índices do seu destino`],
  [/^(?:(Port )(\S+)|(.+?)) of (\S+) has (\d+) (bit|element)s?, and (.+) has (\d+): connect \d+ (?:bit|element)s?$/,
    (m, port, p, part, of, n, unit, w, k) => `${port ? `O porto ${p}` : part} de ${of} tem ${count(n, unit)}, e ${w === 'what is connected to it' ? 'o que lhe está ligado' : w} tem ${k}: ligue ${count(n, unit)}`],
  [/^Port (\S+) of (\S+) has (\d+) (bit|element)s? in its component, and (.+) has (\d+): connect \d+ (?:bit|element)s?, or declare the component as the entity is, with (\d+)$/,
    (m, p, of, n, unit, w, k, e) => `O porto ${p} de ${of} tem ${count(n, unit)} no seu componente, e ${w === 'what is connected to it' ? 'o que lhe está ligado' : w} tem ${k}: ligue ${count(n, unit)}, ou declare o componente como está a entidade, com ${e}`],
  [/^Port (\S+) of (\S+) has (\d+) (bit|element)s? in its entity, and (\d+) in its component: declare the component as the entity is$/,
    (m, p, of, n, unit, k) => `O porto ${p} de ${of} tem ${count(n, unit)} na sua entidade, e ${k} no seu componente: declare o componente como está a entidade`],
  [/^integer (-?\d+) compared with (a signed|an unsigned) vector of (\d+) bits?(?:: it does not fit, and is taken as (-?\d+)|, which has no such value)$/,
    (m, n, k, w, as) => `O inteiro ${n} é comparado com um vetor ${k === 'a signed' ? 'com' : 'sem'} sinal de ${w} ${w === '1' ? 'bit' : 'bits'}${as === undefined ? ', que não tem esse valor' : `: não cabe nele, e é tomado como ${as}`}`],
  [/^A range goes over whole numbers or the values of an enumeration, not (an? .+)$/, (m, k) => `Um intervalo percorre números inteiros ou os valores de uma enumeração, não ${kind(k)}`],
  [/^A range's two bounds are of one type, and these are (an? .+) and (an? .+)$/, (m, l, r) => `Os dois limites de um intervalo são do mesmo tipo, e estes são ${kind(l)} e ${kind(r)}`],
];

/** The Portuguese of a message on the types of VHDL's expressions; null for another text. */
export function vhdlTypeText(text) {
  const [, said, later] = /^([\s\S]*)\.( \(VHDL-2008 accepts it\))?$/.exec(text) || [];
  if (said === undefined) return null;
  const end = `.${later ? ' (o VHDL-2008 aceita-o)' : ''}`;
  for (const [re, rep] of WHOLE) if (re.test(said)) return said.replace(re, rep) + end;
  for (const [re, make] of WRONG) {
    const m = re.exec(said), how = m && fix(m.at(-1));
    if (how) return `${make(...m.slice(1, -1))}: ${how}${end}`;
  }
  const w = WANTED.exec(said), how = w && fix(w[6]), place = w && PLACES.find(([re]) => re.test(w[1]));
  return how && place ? `${w[1].replace(...place)}${w[3] ? ' aqui' : ''} ${kind(w[2])}, e ${subject(w[4])} é ${kind(w[5])}: ${how}${end}` : null;
}
