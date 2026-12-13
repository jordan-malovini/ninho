# Hardware do Ninho

O Ninho é a central: fica ligado na tomada, perto de onde o Wi-Fi da casa alcança, e conversa com os módulos pelo rádio. Não tem sensor nem relé. As peças são poucas, e quase todas iguais às dos outros módulos, para usar o mesmo estoque.

## Peças

| Função | Peça | Ligação | Precisa? |
| --- | --- | --- | --- |
| Placa | ESP32-S3 N16R8 (a mesma do Sabiá, do Sabiá Lite e do Bem-te-vi) | – | Sim |
| Rádio de longo alcance | Módulo LoRa SX1262, 915 MHz (ex.: Ebyte E22-900M22S ou similar) | SPI (FSPI) + 3 pinos | Sim, é o principal |
| Antena do rádio | Antena 915 MHz, de preferência externa à caixa, com cabo e conector SMA ou IPEX | – | Sim |
| Rádio de perto | ESP-NOW, do próprio ESP32 | – | Já vem na placa |
| Hora sem internet | RTC DS3231, com pilha | I²C | Recomendado |
| Registro | Cartão microSD (guarda todos os módulos; sem ele, a memória da placa) | SPI próprio (HSPI) | Recomendado |
| Energia | Fonte 5 V, 2 A, e capacitor de 470 µF perto do ESP | – | Sim |
| Distribuição | Placa de expansão com bornes (5 V, 3V3, GND), como no Sabiá | – | Recomendado |
| Caixa | Impressa em 3D, com furo para a antena e ventilação | – | Sim |

### Sobre a antena

É a peça que mais faz diferença no alcance:
- Antena **externa**, no alto, de preferência acima do telhado ou da mata. Cada metro a mais de altura ajuda mais que qualquer ajuste no firmware.
- Cabo de antena o mais curto possível. Para mais de 2 m, use cabo de baixa perda (RG58 ou melhor).
- Antena **sempre ligada** antes de ligar o rádio: transmitir sem antena pode queimar o módulo.
- Conferir se o módulo é da faixa de **915 MHz** (a usada no Brasil) e se tem homologação da Anatel.

### Por que o RTC

O Ninho dá a hora certa aos módulos pelo rádio. Com internet, ele acerta pelo NTP. Sem internet (queda da rede ou do Wi-Fi), só um RTC com pilha mantém a hora depois de uma queda de energia. Sem a hora, o João-de-Barro e o Sabiá Lite ficam sem saber quando é a próxima rega.

## Mapa de pinos (ESP32-S3)

| GPIO | Ligado em | Observação |
| --- | --- | --- |
| 12, 11, 15, 10 | LoRa: SCK, MOSI, MISO, CS | **Iguais aos do Bem-te-vi** |
| 17, 18, 16 | LoRa: DIO1, BUSY, RESET | |
| 21, 9 | SDA e SCL do I²C | RTC DS3231 (os mesmos pinos dos outros módulos) |
| 38, 39, 40, 41 | Cartão SD: CS, SCK, MISO, MOSI | HSPI, os mesmos dos outros módulos |
| 48 | LED RGB da própria placa | |
| 1, 2, 4, 5, 6, 7, 13, 14, 42, 47 | Livres | Para o que vier depois (um display pequeno, um botão) |

Os pinos do rádio mudaram: antes o BUSY ficava no GPIO 8, que não lê na placa da Rev A, e o RESET no 9, que é o SCL do I²C nos outros módulos. Agora o Ninho e o Bem-te-vi usam a mesma fiação do rádio. Dá para trocar em **Ajustes › Rádio LoRa**.

### Pinos evitados

| GPIO | Motivo |
| --- | --- |
| 0, 3, 45, 46 | Pinos de boot (strapping) |
| 8 | Não lê na placa da Rev A |
| 19, 20 | USB nativo (o serial vai por ele) |
| 26 a 32 | Memória flash |
| 33 a 37 | PSRAM octal (placa N16R8) |

## Ligações

| Módulo LoRa | ESP | | RTC DS3231 | ESP |
| --- | --- | --- | --- | --- |
| VCC | 3V3 | | VCC | 3V3 |
| GND | GND | | GND | GND |
| SCK | GPIO 12 | | SDA | GPIO 21 |
| MOSI | GPIO 11 | | SCL | GPIO 9 |
| MISO | GPIO 15 | | 32K, SQW | soltos |
| NSS (CS) | GPIO 10 | | | |
| DIO1 | GPIO 17 | | | |
| BUSY | GPIO 18 | | | |
| NRST | GPIO 16 | | | |

O cartão SD liga como no Sabiá (`sabia/docs/hardware.md`).

## O que o firmware ainda precisa ganhar

- Ler o RTC: acertar a hora por ele ao ligar e gravar nele quando acertar pelo NTP.
EOF
