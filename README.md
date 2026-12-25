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

## Hardware

ESP32-S3 N16R8 (16 MB), módulo LoRa SX1262 de 915 MHz com antena externa, RTC DS3231, cartão microSD e fonte 5 V: peças, pinos e ligações em [docs/hardware.md](docs/hardware.md).

## A decidir

- Alcance real do LoRa na roça, com morro e café no caminho. Fazer teste de alcance antes de comprar tudo.
- Proteção das mensagens do rádio (hoje vão abertas) e as regras da Anatel para a largura de banda do LoRa: antes de ligar o LoRa de verdade.

## Estado

Firmware pronto para o primeiro teste, ainda não testado na placa: página com todas as guias (Painel, Solo, Clima, Rega, Gráficos, Histórico e os Ajustes de cada módulo), rede própria + Wi-Fi da casa, ESP-NOW e LoRa. **As peças só serão compradas depois que o João-de-Barro estiver pronto.**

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
tools/     ferramentas (base comum, páginas dos módulos, painel do Drive)
assets/    logo e fotos
```

## Licença

- **Firmware, ferramentas e documentação:** MIT
- **Hardware:** CC BY-SA 4.0
