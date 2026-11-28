# Síntese e otimização automáticas: estado da arte

Linha de investigação: a síntese e otimização automáticas (EDA) dependem, em todas as etapas, de heurísticas sem
garantia de otimalidade. O documento organiza-se em seis frentes, cada uma com problemas em aberto:

1. HLS: escalonamento, alocação e atribuição decididos em separado num problema conjunto NP-difícil (§2);
2. síntese lógica: sem forma canónica multinível, com sequências de transformações escolhidas por heurística, e a
   síntese exata só viável com poucas entradas (§3);
3. physical design: placement e routing de dimensão enorme, com a dependência circular timing → routing → placement →
   estimativas de timing e iterações sem garantia de convergência (§4, §5, §6);
4. previsibilidade: a qualidade só se conhece no fim do fluxo (§7);
5. aprendizagem automática aplicada à EDA (§8);
6. equivalência e correção das otimizações agressivas, sobretudo as sequenciais (§9).

Para cada frente: o que se sabe da distância ao ótimo, os métodos exatos e os limites inferiores que existem, as
lacunas, e onde está o Silinx (§10–§12). Versão 2, 2026-11-28.

## 1. O problema em cada fase

| Fase | Problema | Complexidade | Prática industrial / aberta |
|---|---|---|---|
| HLS: escalonamento | atribuir operações a ciclos com recursos e período limitados | NP-difícil (com recursos) | list scheduling, SDC (Vitis HLS, LegUp, Bambu) |
| HLS: modulo scheduling | pipeline de laços, II mínimo | NP-difícil | Modulo SDC, iterative modulo scheduling |
| HLS: binding | partilha de unidades e registos | NP-difícil em geral | coloração de grafos de intervalos, heurísticas |
| Síntese lógica | rede mínima | NP-difícil | reescrita AIG (ABC), sem certificado |
| Mapeamento em LUTs | profundidade mínima | **polinomial** (FlowMap) | ABC `if`, recuperação de área heurística |
| Mapeamento em LUTs | área mínima | NP-difícil | heurísticas |
| Placement | comprimento de ligações / atraso | NP-difícil | annealing (VPR), analítico (HeAP, elfPlace, Vivado) |
| Routing | encaminhamento legal, atraso mínimo | NP-completo (routabilidade) | PathFinder (negotiated congestion), em todos |

## 2. HLS

**Heurísticas clássicas.** List scheduling e force-directed scheduling (Paulin e Knight, 1989) continuam a ser a
base. O SDC (Cong e Zhang, DAC 2006), que é o escalonador do LegUp e o modelo do Vitis HLS, formula as restrições
como diferenças entre variáveis contínuas. Resolve-se em tempo polinomial por LP, mas as restrições de recursos entram
de forma heurística ([Zhang e Liu, ICCAD 2013](https://www.csl.cornell.edu/~zhiruz/pdfs/sdcmod-iccad2013.pdf)).

**Métodos exatos.**
- ILP clássico (Hwang, Lee e Hsu, "FAST", 1991): usa O(m·n) variáveis binárias. É exato, mas só serve para grafos
  pequenos ([Cornell ECE 6775](https://www.csl.cornell.edu/courses/ece6775/pdf/lecture10.pdf)).
- Moovac (Oppermann et al., CASES 2016 e TRETS 2019): ILP de modulo scheduling que procura o II ótimo. Medido contra
  o Modulo SDC, o SDC acerta no ótimo ou perto dele na maioria dos laços pequenos e médios, e diverge nos grandes
  ([CASES 2016](https://www.esa.informatik.tu-darmstadt.de/assets/publications/materials/2016/paper_cases2016.pdf),
  [TRETS 2019](https://www.esa.informatik.tu-darmstadt.de/assets/publications/materials/2019/2019_TRETS_JO.pdf)).
- Escalonamento exato escalável com recursos: reporta mais de 100× de rapidez face ao ILP, com latência ótima
  ([NSF PAR 10064563](https://par.nsf.gov/servlets/purl/10064563)).

**Lacuna.** Há poucos estudos que meçam o gap das ferramentas de produção em código real, juntando escalonamento,
binding e o atraso real após o P&R. Os resultados exatos tratam o escalonamento isolado, com atrasos estimados.

## 3. Síntese lógica e mapeamento

- **Profundidade ótima:** o FlowMap (Cong e Ding, 1994) resolve o mapeamento em k-LUTs com profundidade ótima em
  tempo polinomial. A área ótima é NP-difícil
  ([EPFL, ASP-DAC 2017](https://si2.epfl.ch/demichel/publications/archive/2017/2017_aspdac_1.pdf)).
- **Estudos de otimalidade:** os benchmarks LEKO/LEKU (Cong e Minkovich, 2007) têm ótimo conhecido e mostraram gaps
  grandes nas ferramentas de síntese da época. O mesmo grupo tinha feito antes o PEKO para o placement (ver §4).
  Ling, Singh e Brown (DAC 2005) usam SAT para mapear subcircuitos pequenos no número mínimo de LUTs
  ([U. Toronto](https://www.eecg.utoronto.ca/~brown/papers/dac05-ling.html)).
- **Síntese exata por SAT:** procura a rede mínima de uma função pequena. Aplicada localmente durante a reescrita
  ("on the fly"), reduz em média cerca de 4% o tamanho de redes de 4-LUTs face aos melhores scripts do ABC
  ([Riener et al.](https://si2.epfl.ch/demichel/publications/archive/2019/Riener-fly.pdf),
  [Chu et al., TCAD 2020](https://si2.epfl.ch/~demichel/publications/archive/2020/chu.pdf)). Há também otimização
  com don't-cares por SAT no ABC (`mfs2`,
  [IWLS 2017](https://people.eecs.berkeley.edu/~alanmi/publications/2017/iwls17_mfs.pdf)) e decomposição por SAT
  para mapeamento orientado ao atraso ([arXiv 2406.06241](https://arxiv.org/pdf/2406.06241)).

**Padrão.** Os métodos exatos ganham escala quando são usados localmente, em janelas pequenas, dentro de um fluxo
heurístico.

## 4. Placement

- **Heurísticas:** o simulated annealing (VPR, Betz e Rose, 1997) é a referência académica. O placement analítico
  (HeAP, Gort e Anderson, FPL 2012, usado pelo nextpnr; elfPlace; DREAMPlaceFPGA em GPU) domina nos dispositivos
  grandes ([DREAMPlaceFPGA-MP](https://arxiv.org/pdf/2311.08582),
  [OpenPARF](https://arxiv.org/pdf/2306.16665), [RippleFPGA](https://personal.hkust-gz.edu.cn/yuzhema/papers/C3-ICCAD2017-RippleFPGA.pdf)).
- **Otimalidade:** os benchmarks PEKO (Chang, Cong et al., 2003) foram construídos com um placement ótimo conhecido.
  As ferramentas da época ficavam 40% a 2× acima do ótimo em comprimento de ligações. Depois de publicados, o gap
  caiu para cerca de 20% em poucos anos, o que mostra o valor de um benchmark com ótimo
  ([Cong e Minkovich](https://escholarship.org/content/qt7jg9165f/qt7jg9165f.pdf)). Atenção: o PEKO mede o
  comprimento de ligações, não o atraso.
- **Exatos:** há ILP de mapeamento, placement e routing em conjunto, mas só para circuitos minúsculos
  ([Nishiyama et al., IEICE 2012](https://www.ieice.org/ken/paper/2012112770Yu/eng/)). Há também ILP/SAT/SMT para
  placement detalhado por janelas ([Nikolić et al., FPL 2020](https://www.epfl.ch/labs/lap/wp-content/uploads/2021/10/NikolicAug20_TimingDrivenPlacementForFpgaArchitecturesWithDedicatedRoutingPaths_FPL20.pdf),
  [EPFL, LUT-level interconnect](https://infoscience.epfl.ch/record/299261?ln=en)) e ILP exato para a colocação de
  I/O com vários standards (TCAD 2004).
- **Aprendizagem automática:** RL para escolher os movimentos do annealing (RLPlace) e estimação de congestionamento
  ([inquérito, arXiv 2303.10508](https://arxiv.org/pdf/2303.10508)). Nenhum destes trabalhos dá certificado.

**Lacuna.** Não encontrei nenhum trabalho que dê limites inferiores certificados de atraso ou de comprimento de
ligações para o placement de designs reais em FPGAs comerciais (pesquisa feita, sem resultado direto).

## 5. Routing

- **PathFinder** (McMurchie e Ebeling, 1995): negociação de congestionamento. É usado por variantes de todos os
  fabricantes e pelo nextpnr (router2). Dado o placement, chega a soluções "perto do ótimo", mas não o prova
  ([TU Darmstadt](https://www.esa.informatik.tu-darmstadt.de/archive/twiki/pub/Lectures/AlgorithmenImChipEntwurfDe/router-pathfinder.pdf)).
- **SAT:** a routabilidade exata por SAT tem sido estudada desde Nam, Sakallah e Rutenbar (FPGA 1999/2002), com
  provas de não-routabilidade para larguras de canal dadas. Há também híbridos PathFinder+SAT (Gort e Anderson,
  [FPL 2011](https://janders.eecg.utoronto.ca/pdfs/gort_fpl2011.pdf),
  [TVLSI](https://janders.eecg.utoronto.ca/1387/readings/gort_tvlsi.pdf)), em que o SAT dá a legalidade e não a
  otimalidade.
- **Routing diferenciável** em UltraScale ([DiffRouter, arXiv 2610.33510](https://arxiv.org/pdf/2610.33510)).

## 6. Co-otimização entre fases

O atraso real só é conhecido depois do routing, mas o HLS escalona com estimativas. O TAPA faz co-otimização do HLS
com o floorplan em FPGAs grandes ([arXiv 2209.02663](https://arxiv.org/pdf/2209.02663)). As ferramentas comerciais
iteram (Vitis com "estimated vs. post-route"), mas sem garantias.

## 7. Previsibilidade

- As estimativas logo a seguir ao HLS são pouco fiáveis: os números após a síntese podem diferir muito dos números
  após o routing ([arXiv 2205.12397](https://arxiv.org/pdf/2205.12397.pdf)).
- Modelos de regressão treinados sobre os relatórios do HLS reduzem o erro das estimativas
  ([Dai et al., FCCM 2018](https://par.nsf.gov//servlets/purl/10064559)).
- As GNN sobre o grafo do design preveem a qualidade de um design não visto em milissegundos. O erro é até 74% menor
  do que o da estimativa do Vitis HLS ([Politecnico di Torino](https://iris.polito.it/retrieve/handle/11583/2979565/694828)),
  ou inferior a 10% com GNN hierárquicas ([arXiv 2401.08696](https://arxiv.org/html/2401.08696v1)). Estes números são
  reportados pelos próprios autores.
- **Lacuna:** a previsão não traz intervalo de confiança nem limite garantido, e generaliza mal para famílias de
  dispositivos que não estavam no treino.

## 8. Aprendizagem automática aplicada à EDA

- **Placement por RL:** o trabalho da Google (Nature 2021, "AlphaChip") foi reavaliado em código aberto por Cheng,
  Kahng et al. (ISPD 2023 e uma versão atualizada). Nessa reavaliação, o simulated annealing e os placements humanos
  continuam melhores, com muito menos recursos
  ([arXiv 2302.11014](https://arxiv.org/abs/2302.11014v3), [UCSD](https://vlsicad.ucsd.edu/Publications/Conferences/396/c396.pdf)).
  Markov ("The False Dawn") chega a uma crítica semelhante
  ([arXiv 2306.09633](https://arxiv.org/pdf/2306.09633v8.pdf)). A controvérsia é sobretudo de reprodutibilidade e de
  linhas de base.
- **Sequências de otimização:** o DRiLLS usa RL (A2C) para escolher a sequência de comandos do ABC
  ([arXiv 1911.04021](https://arxiv.org/pdf/1911.04021)).
- **RTL gerado por LLM:** os benchmarks VerilogEval (156 problemas do HDLBits;
  [v1](https://arxiv.org/pdf/2309.07544), [v2](https://arxiv.org/html/2408.11053v2)) e RTLLM medem pass@k em
  simulação. Treino por RL com feedback de testbenches ([arXiv 2504.15804](https://arxiv.org/pdf/2504.15804)). Só
  recentemente se começou a pontuar também a qualidade da síntese, além da correção
  ([arXiv 2603.11287](https://arxiv.org/html/2603.11287v1)).
- **Em aberto:** a generalização entre designs, linhas de base honestas (comparar com annealing bem afinado) e a
  verificação do que é gerado. Um teste que passa não prova a equivalência (ver §9).

## 9. Equivalência e correção

- A equivalência combinacional é coNP e resolve-se bem na prática (SAT, ABC `cec`).
- A equivalência sob retiming e ressíntese sem limite é **PSPACE-completa**, tão difícil como a equivalência
  sequencial geral ([Jiang e Hung, ICCAD 2007](https://alcom.ee.ntu.edu.tw/assets/publications/iccad07-ts.pdf)).
- O retiming puro admite invariantes cuja indutividade se verifica em coNP
  ([arXiv 2607.27498](https://arxiv.org/pdf/2607.27498)). Na prática faz-se o emparelhamento dos flip-flops e depois
  CEC, ou o `dprove` do ABC com retiming para a frente, ou BMC limitado a C ciclos
  ([Markov, IWLS 2007](https://web.eecs.umich.edu/~imarkov/pubs/misc/iwls07-retime.pdf)).
- **Em aberto:** a certificação barata das transformações do HLS (C → RTL), em que a equivalência é entre um programa
  e uma máquina com outro escalonamento. Hoje faz-se sobretudo por co-simulação, que não é prova.

## 10. Síntese: onde estão as lacunas

1. **Benchmarks com ótimo conhecido para dispositivos reais.** O PEKO e o LEKO usam arquiteturas académicas.
   Não há um conjunto com ótimo certificado num FPGA real e com bitstream verificável.
2. **Gap ponta a ponta.** Os estudos medem uma fase de cada vez, e ninguém mede a distância do C ao período final.
3. **Limites inferiores** do período e da área para designs reais: praticamente inexistentes.
4. **Exato local dentro do heurístico**, que é o padrão que funciona na síntese lógica, ainda está pouco explorado no
   HLS e no placement temporizado de FPGAs.
5. **Previsão com garantias:** as estimativas precoces não trazem limites.
6. **ML reprodutível e verificado:** faltam linhas de base fortes e verificação formal do que é gerado.
7. **Equivalência C → RTL** do HLS: é feita por co-simulação, não por prova.

## 11. O Silinx neste quadro

- **HLS** (`core/c-schedule.js`, `core/c-pipe-sched.js`, `core/c-bind.js`): o encadeamento de operações faz-se
  enquanto cabem no período, e um estado que não cabe é partido em cadeia. Há modulo scheduling com II e binding de
  multiplicações. Tudo isto é heurístico e não reporta o gap.
- **Síntese:** Yosys com ABC.
- **P&R:** nextpnr (fork `nextpnr-spartan`), com HeAP/SA e router2.
- **Verificação:** a ferramenta `verify` (equivalência entre módulos, asserções provadas, contra-exemplo como
  testbench) e a co-simulação do HLS.
- **Referências:** o ISE e o Vivado servem de oráculo industrial (bitstream idêntico, comparação semanal de qualidade
  com o XST).
- **Vantagens únicas:** o fluxo é aberto de ponta a ponta, os dispositivos são reais e pequenos (Spartan-3E, iCE40),
  o que torna viáveis instâncias exatas, e os exemplos formam um corpus com intenção conhecida.

## 12. Próximos passos propostos

1. Escalonador ILP de referência para o HLS (HiGHS ou GLPK em WASM). Comparar com o atual nos testes `c-*`/`cpp-*`
   em latência, recursos e II.
2. Placement exato (ILP/SAT) para os exemplos pequenos num iCE40 ou Spartan-3E. Medir o gap do nextpnr em
   comprimento de ligações e em período.
3. Limites inferiores (relaxação LP) reportados junto ao resultado, também como ferramenta pedagógica.
4. Reotimização exata em janelas no caminho crítico.
5. Equivalência provada do HLS: o RTL gerado contra um modelo de referência do C, com o `verify`, nos casos limitados.
6. Previsão precoce com limites: a estimativa do HLS calibrada contra o resultado após o routing, nos exemplos.

Cada passo será uma issue quando avançarmos.

## Referências a confirmar (citadas de memória, sem fonte obtida nesta pesquisa)

Nature 2021 (Mirhoseini et al.); Paulin e Knight 1989; Hwang, Lee e Hsu 1991; Cong e Zhang DAC 2006; Cong e Ding 1994 (FlowMap); Betz e Rose 1997
(VPR); McMurchie e Ebeling 1995 (PathFinder); Gort e Anderson FPL 2012 (HeAP); Chang, Cong et al. 2003 (PEKO); Cong
e Minkovich 2007 (LEKO); Nam, Sakallah e Rutenbar (routing SAT).
