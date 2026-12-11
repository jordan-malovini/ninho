# NINHO

**Central do ecossistema**

Módulo que fica dentro de casa, perto do Wi-Fi, e junta todos os outros módulos num lugar só: recebe os dados de todos, guarda, mostra numa página única e manda as ordens.

Autor: Jordan · Projeto futuro (só ideia, nada comprado) · Dezembro de 2026

---

## O que é

Hoje cada módulo fala sozinho com o Wi-Fi e com o Google Drive. Isso só funciona onde o Wi-Fi alcança. O NINHO muda isso: ele é o único que precisa do Wi-Fi da casa. Os outros módulos falam com ele por rádio LoRa (915 MHz), que alcança bem mais longe.

```
                       Wi-Fi da casa ── Google Drive
                             │
                         [ NINHO ]   página única, scripts, histórico
                             │  LoRa 915 MHz
         ┌───────────────────┼───────────────────┐
   [ Sabiá Lite ]      [ Bem-te-vi ]     [ João-de-Barro ] x N
   relés e tela        estação           sensores de solo
   sempre ligado       meteorológica     dormem e acordam
```

## Papel no ecossistema

- **Recebe e guarda** as leituras de todos os módulos, cada um com seu ID e tipo.
- **Página única:** o agricultor entra no NINHO e vê e comanda tudo dali.
- **Só ele fala com a internet:** Google Drive, Apps Script e acerto da hora ficam só nele. Os módulos ficam mais simples.
- **Repassa as ordens:** por exemplo, manda ao Sabiá Lite a rega do dia e a leitura do solo e do clima.
- **Devolve a hora certa** aos módulos, para eles não precisarem de relógio próprio.

## Princípios

1. **Nada para se o NINHO cair.** O Sabiá Lite continua regando pela agenda que já tem, e os sensores guardam as leituras para mandar depois.
2. **Uma mensagem para todos:** o mesmo formato binário pequeno já proposto no João-de-Barro ([comunicação](https://github.com/jordan-malovini/joao-de-barro/blob/main/docs/comunicacao-sabia.md)), com um campo que diz o tipo do módulo.
3. **Módulos que dormem** (João-de-Barro) falam de tempo em tempo. **Módulos na tomada** (Sabiá Lite, Bem-te-vi) ficam ligados o tempo todo, mandando estado e recebendo ordens.

## Ideia inicial de hardware

| Peça | Observação |
| --- | --- |
| ESP32 com Wi-Fi (S3 ou C6) | O NINHO fica na tomada, então consumo não é problema |
| Módulo LoRa 915 MHz (SX1262 ou SX1276) | Liga pelo SPI (SCK, MISO, MOSI, CS) mais 2 ou 3 pinos (RESET, DIO1/IRQ, BUSY). Frequência permitida no Brasil: 915 a 928 MHz |
| Antena externa boa | É a peça que mais faz diferença no alcance. Antena alta, fora da parede, se der |
| Fonte 5 V | Sem bateria no começo. Uma bateria pequena segura o NINHO numa queda de energia |
| Caixa pequena | Pode ficar dentro de casa |

Placas prontas com ESP32 + LoRa + antena (tipo Heltec ou LilyGO) reduzem a montagem a quase zero e combinam com a preferência de usar o mínimo de peças. **(a pesquisar)**

## A decidir

- Placa (pronta com LoRa ou ESP32 + módulo separado).
- Protocolo: endereço de cada módulo, pareamento, confirmação de recebimento, criptografia simples.
- Alcance real do LoRa na roça, com morro e café no caminho. Fazer teste de alcance antes de comprar tudo.
- Se a página e os scripts do Drive do Sabiá e do João-de-Barro migram inteiros para cá.

## Estado

Estrutura pronta e firmware inicial (11/12/2026), ainda não testado na placa: página com todas as guias (Painel, Solo, Clima, Rega), rede própria + Wi-Fi da casa e escuta dos módulos por ESP-NOW. Falta o LoRa. **As peças só serão compradas depois que o João-de-Barro estiver pronto.**

## Documentação e código

| Onde | O quê |
| --- | --- |
| [firmware/](firmware/README.md) | Como compilar, gravar e abrir a página |
| [comum/](comum/README.md) | O que é igual em todos os módulos (página, rede, ajustes, mensagem de rádio) |
| [docs/decisoes/](docs/decisoes/) | Por que cada escolha foi feita |
| [CHANGELOG.md](CHANGELOG.md) | Histórico de versões |

## Estrutura do repositório

```
README.md  CHANGELOG.md
comum/     base igual em todos os módulos (a original fica no ninho)
docs/      decisões e diário
firmware/  código (src, lib, test) e página (pagina, data)
hardware/  esquemas, placa e caixa
tests/     roteiros de bancada e de campo
tools/     ferramentas (atualizar_comum.py)
assets/    logo e fotos
```

## Licença

- **Firmware, ferramentas e documentação:** MIT
- **Hardware:** CC BY-SA 4.0
