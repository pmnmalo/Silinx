# Modos de projeto: Circuito, Placa, Sistema

[Guia do utilizador](README.md) · [English](../en/modes.md) · Português

Cada projeto do Silinx está num de três **modos**, cada um um passo à frente do anterior. O **Novo Projeto…** (New
Project…) pergunta primeiro o modo, com três cartões, e um projeto pode mudar de modo depois com **Projeto ▸ Mudar o
Modo…** (Project ▸ Change Mode…).

| Modo | Para que serve | O que mostra |
|---|---|---|
| **Circuito** (Circuit) | Componentes elementares sem placa: portas, flip-flops, circuitos numa breadboard, esquemáticos, tabelas de verdade, máquinas de estados, fluxogramas ASM, redes de Petri, desenhados e simulados. | Os seus desenhos e a sua simulação. Sem placa, sem restrições, sem síntese nem implementação, e sem HDL à vista (cada desenho continua a fazer o seu HDL, escondido). |
| **Placa** (Board) | Exatamente uma placa, com o seu fluxo, o seu emulador e a sua programação. A placa é uma placa FPGA (o projeto sintetizado, implementado e programado num bitstream) ou uma placa de processador: um Arduino Uno ou Nano, a Explorer 16/32 (PIC24), um Raspberry Pi Pico ou Pico W, um ESP32 DevKitC (o seu firmware compilado e executado). | Uma placa FPGA: as fontes, as restrições e todo o fluxo, o Emulador da Placa. Uma placa de processador: o seu firmware e o Emular, Simular e Programar da placa. |
| **Sistema** (System) | Vários dispositivos ligados por UART, SPI, I²C ou Pmods: placas FPGA, microcontroladores, um terminal série, circuitos. | O seu documento de Sistema (os nós e as suas ligações, desenhados), os ficheiros de cada nó na sua pasta, e a simulação e a emulação do Sistema (ver [Sistemas](systems.md)). |

## Começar um projeto

- **Circuito**: um projeto vazio (o seu topo um desenho: um esquemático, uma máquina de estados, uma tabela de verdade,
  um circuito…), ou um dos exemplos de Circuito, criados sem placa: **gates** (portas lógicas desenhadas num
  esquemático), **breadboard** (chips 74LS ligados numa breadboard), e as versões de Circuito de quatro exemplos FPGA,
  só desenhos, cada uma com uma bancada de teste que a verifica: **traffic-circuit** (o diagrama de estados da
  passadeira e a tabela de verdade das luzes, o seu temporizador um contador da paleta), **blinky-circuit** (um knight
  rider: um contador, portas XOR e um descodificador), **stopwatch-circuit** (dois contadores de décadas, cada um um
  contador e um comparador, começados e parados por um flip-flop T) e **lock-circuit** (a fechadura de combinação: um
  diagrama de estados, uma tabela de verdade, um fluxograma ASM, uma rede de Petri e um 74LS175 numa breadboard).
- **Placa**: o seu cartão pergunta o **Tipo de Placa** (Board Type), FPGA, Arduino, PIC24, Raspberry Pi Pico ou ESP32,
  e a página das definições lista as placas desse tipo. Uma placa FPGA faz o projeto FPGA de todas as versões anteriores
  (vazio ou a partir de qualquer exemplo FPGA, blinky, pong, uart…). Uma placa de processador não precisa de nenhum
  campo da FPGA, e o projeto começa com um firmware que faz piscar o LED da placa (um programa em assembly para um Arduino, um em MicroPython ou CircuitPython
  para um Pico, em MicroPython para um ESP32; o PIC24 começa sem nenhum: o **Novo** da sua linha faz o
  seu `main.c`, o modelo do XC16, um `.s` em assembly ou um cabeçalho, e o **Importar** copia os seus `.c`, `.h`, `.s`,
  `.asm` ou `.hex`), ou a partir de um
  dos exemplos do seu Tipo de Placa: os desenhos dos exemplos FPGA, o mesmo comportamento nos LEDs, botões e ecrã da
  própria placa, com o sufixo da placa no nome, para comparar a solução em hardware e em software do mesmo problema. A
  Explorer 16/32 (PIC24) tem **blinky-pic24** (o knight rider, os seus passos no LCD), **traffic-pic24** (a passadeira),
  **stopwatch-pic24** (com as suas voltas), **clock-pic24** e **lock-pic24** (o código escolhido com o potenciómetro R6),
  em assembly, cada um com o seu `.hex`; os botões S3..S6 fazem as vezes dos botões e interruptores das placas FPGA, as
  primeiras linhas de cada programa dizem quais. O Raspberry Pi Pico tem **blinky-pico**, **traffic-pico**,
  **stopwatch-pico**, **clock-pico**, **lock-pico** e **uart-pico** (a sua consola o terminal), em MicroPython, num shield
  com as peças das placas FPGA: LEDs LD0..LD7, botões BTN0..BTN3, interruptores SW0..SW3 e um LCD 16x2 como mostrador,
  os mesmos nomes e o mesmo comportamento. O ESP32 DevKitC tem os mesmos cinco (blinky-esp32 … lock-esp32) no seu shield;
  o seu uart espera que o seu MicroPython leia a sua consola. O Arduino Uno tem os mesmos cinco (blinky-arduino …
  lock-arduino) como sketches Arduino no seu shield, os seus LEDs num registo de deslocamento 74HC595; o `.hex` de cada
  sketch vem com ele, e **Compilar Firmware** (Compile Firmware) volta a fazê-lo quando o arduino-cli está instalado. O
  seu uart espera pelo seu terminal série.

  Selecione a linha
  da placa no painel Design para o seu **Emular Nó** (Emulate Node), **Simular Nó** (Simulate Node) e **Programar Nó**
  (Program Node). Um Arduino, um Pico ou um ESP32 não tem botões, interruptores nem mostrador seus: o **Adicionar Shield**
  (Add Shield) da sua linha põe um circuito à sua volta (`shield/shield.circ.json`: uma placa de ensaio, a sua
  alimentação e a placa), onde os seus botões, interruptores, mostradores de 7 segmentos, LCD e LEDs se ligam aos seus
  pinos; o Emular Nó e o Simular Nó da sua linha correm então a placa com o seu shield. No emulador, o `Serial` de um
  Arduino e a USB-UART do Explorer são um terminal próprio (a consola de um Pico e de um ESP32 é a do seu REPL), e um
  clique num pino de um conector que nenhum shield use fixa-o a 0 ou a 1 ou faz dele um botão de pressão.
- **Sistema**: um Sistema vazio, ou um exemplo de Sistema (uart-avr, spi-avr, i2c-avr, regs-avr, uart-fpga-pic24, adc-pmod,
  uart-fpga-pico, uart-fpga-esp32, uart-zynq, regs-zynq; os três primeiros antes chamados uart-pic24, uart-pico e
  uart-esp32, nomes que ainda os abrem, também num link).

Os Sistemas, e com eles as placas de processador, estão na versão de desenvolvimento até estarem estáveis.

## Mudar de modo

**Projeto ▸ Mudar o Modo…** mostra os três cartões, o do projeto marcado. Escolha outro e o diálogo diz o que a mudança
faz antes de fazer alguma coisa:

- **Subir não perde nada.** Um projeto de Circuito a que se dá uma placa passa a projeto de Placa (o seu ficheiro de
  restrições escrito a partir dos pinos da placa). Um projeto de Placa passa a Sistema: a sua placa é o primeiro nó do
  Sistema, os seus ficheiros vão para a pasta do nó (`fpga/`: um Sistema constrói cada nó a partir da sua pasta) e o seu
  documento de Sistema é escrito. Acrescente-lhe os outros dispositivos no editor de Sistema.
- **Descer é permitido, com um aviso** que diz cada coisa perdida: um Sistema que desce a Placa fica com um dos seus nós
  FPGA ou de microcontrolador (a primeira FPGA, ou o escolhido) e perde os outros e as ligações; uma Placa que desce a
  Circuito perde a sua placa, o seu ficheiro de restrições e as fontes HDL que nenhum desenho faz. Cada perda é também
  um aviso na consola.

Nada é apagado: o que sai do projeto fica na sua pasta no disco, e uma versão do projeto é guardada mesmo antes da
mudança (**Projeto ▸ Versões…** restaura-a). Uma ida e volta Placa → Sistema → Placa devolve a mesma placa, o mesmo
módulo de topo e as mesmas restrições.

O firmware de uma placa de processador não é um desenho, por isso o seu projeto não desce a Circuito.

## Projetos feitos antes dos modos

Abrem como estão, sem nada para converter: um projeto de desenho e simulação ("Lógica Digital") é um projeto de
Circuito, um projeto FPGA um projeto de Placa, um projeto Embebido / SoC ou de Sistema um projeto de Sistema. Os seus
ficheiros não são tocados. A afinação de um Sistema, Embebido / SoC ou Sistema (os tipos de nós que permite), continua
nas **Propriedades do Projeto** (Design Properties).

## Para um assistente de IA

O servidor MCP faz o mesmo ([O Silinx para um assistente de IA](ai-mcp.md)): o `new_project` recebe `mode` (`circuit`,
`board`, `system`) e uma placa de processador como `board`; o `new_project_from_example` recebe `mode circuit` para um
exemplo de Circuito; o `list_examples` dá os modos e o Tipo de Placa de cada exemplo (o seu `mode` e o seu `board_type`
listam só esses), e o `new_project_from_example` cria o exemplo de uma placa de processador noutra placa do seu tipo
(`board`); o `set_design_properties` com `mode` muda o modo de um projeto, uma descida
só com `confirm`, a recusa a dizer o que se perderia; o `project_info` e o `list_projects` dão o modo de cada projeto.
