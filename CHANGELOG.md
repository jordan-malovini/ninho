# Changelog

## [0.2] - em desenvolvimento

### Corrigido (24/12/2026): revisão do ecossistema
- Um módulo que está no Wi-Fi e também no rádio aparece **uma vez só** (lista, cartões, mapa, gráficos e registro).
  Dois João-de-Barro de fábrica não se misturam mais: cada um tem o número de rádio dele ("Sensor 1", "Sensor 2").
- Dado velho não parece atual: controlador sem notícia não aparece "regando"; a estação diz há quanto tempo é o dado.
- Sensor com defeito (fio solto) ou sem leitura não vira número (antes: umidade 6553%).
- Registro e Drive: não grava dado velho nem valor inexistente; um dia que não deu para ler agora é tentado de novo.
- Sabiá Lite: recebe um sensor por nome (a leitura mais nova) e não recebe sensor com defeito.
- Senha trocada pelo Ninho: ele passa a usar a nova. Pedidos automáticos não seguram o Wi-Fi do João-de-Barro.
- Placa N16R8 com os 16 MB (duas partições de 6 MB para o programa); a atualização recusa arquivo de placa menor.
- Base comum 0.5.0: não trava ao ligar sem o módulo LoRa; a página não congela sem internet; atualização só com
  senha e só do próprio módulo; hora aceita só de quem pode.
- Drive: o script único (`comum/drive/Sitio.gs`) também manda e-mail de alerta (opcional; rode `instalarAlertas`).
- Ajustes dos módulos: páginas novas embutidas; com a sessão vencida, o Ninho entra de novo para não guardar
  uma cópia com campos escondidos.
- Quem fala só pelo rádio não é mais procurado pelo Wi-Fi a cada volta.
- O sensor que fala só pelo rádio manda ao Sabiá Lite a faixa calculada com os limites **dele**.
- Wi-Fi sem economia de energia (para não perder as mensagens dos sensores); responde também à leitura repetida.
- Sabiá Lite fora do ar não faz o Ninho pedir leituras sem parar; clima do rádio vale pela hora em que foi medido.
- Um dia do registro que não puder ser lido não trava o envio dos outros ao Drive.

### Adicionado (13/12/2026): ajustes de cada módulo direto no Ninho
- Ajustes › Configurar módulos abre a tela de Ajustes do módulo **da memória do Ninho**: as páginas de cada tipo de
  módulo vão embutidas no firmware (`firmware/modulos/`, `embutir_modulos.py`; para trazer as novas,
  `tools/atualizar_paginas_modulos.py`) e os ajustes de cada módulo ficam guardados no Ninho (`src/configs.cpp`).
  Abre na hora, mesmo com o módulo longe, dormindo ou só no rádio.
- Salvar guarda no Ninho e entrega ao módulo: pelo Wi-Fi na hora (recusa do módulo aparece na tela); pelo rádio em
  pedaços confirmados quando ele dá notícia (`src/ajustes_radio.cpp`). Pendente no Wi-Fi é tentado de novo a cada
  2 min; a cópia é lida de novo do módulo a cada 30 min. Faixa acima da tela: salvo, entregue (Wi-Fi ou rádio), pendente.
- Quem fala só pelo rádio ganha lugar na lista ("radio-<tipo>-<id>") e tela de Ajustes; o Ninho pede os ajustes dele
  pelo rádio (Ordem EnviarAjustes) para ter a cópia.
- Rádio (ESP-NOW e LoRa) aceita mensagens maiores que 16 bytes (pedaços de ajustes).
- Base comum 0.4.0: ajustes pelo rádio em pedaços (`ComumLogica/src/Ajustes.h`, com testes) e o lado do módulo
  (`ComumRede/src/AjustesRadio.h`); `lerConfig()` e `aplicarConfig()` na base, usados pela página e pelo rádio.

### Adicionado (13/12/2026): relatório do período
- Histórico › Relatório no modelo aprovado (A4, 3 páginas): resumo com destaques montados dos dados, clima
  (temperatura, chuva, vento, umidade e raios por dia), solo (umidade com as faixas, dias em cada faixa, bateria),
  irrigação (minutos por dia e tabela por setor, das regas anotadas na linha do tempo), ocorrências, módulos e
  anotações. Período: últimos 7 dias, últimos 30 dias, mês passado ou duas datas (até 62 dias). Prévia na página,
  Imprimir (ou Salvar como PDF) e Abrir em outra aba (`pagina/relatorio.js`).
- `/api/relatorio` e `/api/eventos` aceitam `desde` e `ate` (AAAA-MM-DD).

### Mudado (13/12/2026): ajustes finos
- Solo: cartões dos sensores dividem a linha (2 = meio a meio, até 5 por linha); gráfico com as linhas de limite
  e os nomes na ponta, como no João-de-Barro (`limites()` no gráfico comum).
- Clima: um gráfico por linha, de ponta a ponta (padrão da base comum) e gráfico de raios. O `/api/historico` de
  `raio`, `raios` e `raio_min` é pedido na hora ao Bem-te-vi, que guarda cada raio. Gráficos: raios na lista.
- Rega: o mesmo desenho do Painel do Sabiá Lite (destaque do setor regando, fila, cartões dos setores, Iniciar
  programa) e pausa por chuva digitada (0 a 14 dias).
- Ajustes de cada módulo: em vez do formulário montado pelo Ninho, a tela de Ajustes do próprio módulo, embutida.
  Rota nova `/m/<n>/...` (acesso.cpp): repassa qualquer pedido ao módulo com a senha dele e devolve a resposta
  inteira (inclusive a página compactada). Precisa da senha do Ninho (cabeçalho ou cookie `ninho_token`).
  Continua dando para copiar os ajustes de um módulo para outro do mesmo tipo.
- Ajustes › Configurar módulos: um cartão por módulo; tocar abre a tela só daquele módulo, que ocupa os Ajustes
  ("‹ Ajustes" volta), em vez de grupos abrindo no meio dos outros.
- Base comum: a senha vale também pelo cookie `<chave>_token`; endereços relativos e `?embutido` na página.

### Adicionado (13/12/2026): clima do Bem-te-vi para o Sabiá Lite
- A cada 5 min, se há estação com notícia de até 15 min (Bem-te-vi pelo Wi-Fi; senão, a última estação do rádio),
  o Ninho manda o clima a cada Sabiá Lite que tem senha guardada: `POST /api/comando {"acao":"climaNinho", ...}`.
  Sem estação, não manda nada, e o Sabiá Lite esconde o clima da página.

### Atualizado (13/12/2026)
- Base comum 0.3.0: o gráfico comum ganhou pontos soltos (um por leitura), troca de forma na Semana e no Mês,
  séries só na dica e cartões que somem; a guia Clima ganhou o gráfico de raios (só aparece com detector).

### Corrigido (13/12/2026)
- Guia Clima: tinha só o gráfico de temperatura. Agora tem os mesmos do Sabiá, com um seletor de período só
  (Dia, Semana, Mês): chuva em barras, temperatura máxima e mínima, umidade do ar, pressão, vento e rajada,
  e luz. No computador ficam dois por linha.
- Gráfico comum (`comum/pagina/grafico.js`, base 0.2.0): `criarGraficos` para vários gráficos com o mesmo
  período, várias séries por gráfico, barras e escala automática. `criarGrafico` continua igual para o Solo.
- `/api/historico` aceita todas as séries da estação (temperatura, temperatura_min, umidade, pressao, luz,
  chuva, vento, rajada). A chuva, gravada como total do dia, sai como quanto choveu em cada ponto.

### Fase 1: achar e mostrar os módulos
- O Ninho procura os módulos no Wi-Fi da casa (mDNS: sabia, sabialite, bemtevi, joaodebarro) a cada 5 min,
  guarda a lista na placa e lê o `/api/estado` de cada um, um por vez, numa tarefa separada.
- Até 10 módulos de cada tipo (`lib/Central/src/Rede.h`, com testes).
- Painel novo: faixa de avisos (sem resposta, solo seco, bateria fraca, Drive com erro, senha de fábrica,
  falta de energia no Sabiá), resumo e um cartão por módulo, com link para a página dele.
- Guias Solo, Clima e Rega somem quando não há módulo daquele tipo.
- Ajustes › Módulos: procurar agora, adicionar pelo endereço, renomear e esquecer.
- Base comum: `prepararEstado(fn)` e `[data-solto]` na página.

### Fase 2: ajustes de cada módulo pelo Ninho
- Ajustes ganha um grupo por módulo ("Ajustes do Sabiá do café"), montado a partir do `/api/config` dele:
  o mesmo formulário serve para Sabiá, Sabiá Lite, Bem-te-vi e João-de-Barro.
- A senha de cada módulo é pedida uma vez e fica guardada no Ninho (`src/acesso.cpp`): cookie de sessão
  no Sabiá, token `X-Token` nos outros. Se a sessão cair, o Ninho entra de novo sozinho.
- `POST /api/modulo` repassa qualquer pedido da página ao módulo com a senha certa.
- Copiar os ajustes de um módulo para outro do mesmo tipo (sem nome, Wi-Fi, senhas, Drive e calibração).
- O Ninho passa a hora para todos: confere a cada 6 h e acerta quem estiver mais de 1 min errado
  (`lib/Central/src/Hora.h`, com testes); botão "Passar a hora para todos".
- `montar_pagina.py` aceita `"scripts"` extras no `modulo.json`.

### Fase 3: rega pelo Ninho
- Guia Rega nova: um cartão por controlador (todos os Sabiás e Sabiás Lite do Wi-Fi), com os nomes dos
  setores lidos do próprio Sabiá, situação (regando, fila, falta de energia, pausa por chuva), saldo do solo.
- Comandos pelo Ninho na API que o Sabiá já tem: ligar e parar setor, pular, rodar programa A/B/C,
  pausa por chuva, retomar ou não depois de falta de energia, parar tudo.
- Sabiá Lite só no rádio: ordens curtas (`Ordem` na mensagem de 16 bytes, com para quem, pedido e prazo),
  enviadas 3 vezes por ESP-NOW em `POST /api/rega/radio`. Quem recebe faz uma vez só e descarta depois do
  prazo (`ordemValeParaMim`, com testes). O Sabiá Lite ainda precisa ganhar o lado que recebe.

### Fase 4: registro de todos, Drive, linha do tempo e relatório
- Registro do Ninho (`src/registro.cpp`): uma linha por módulo a cada 10 min (cartão SD) ou 30 min (memória
  da placa), num arquivo por dia: `07:30;bemtevi;temperatura=27.4;umidade=64` (`lib/Central/src/Linha.h`,
  com testes). Cartão SD opcional (pinos do Sabiá); sem cartão, limpa os dias velhos já enviados quando a
  memória passa de 80%; no cartão guarda 1 ano.
- Linha do tempo (`/api/eventos`): regas que começam e param, solo que muda de estado, bateria fraca, falta
  de energia no Sabiá, módulo que para de responder (mais de 2 h) e volta.
- Relatório da semana (`/api/relatorio`) na guia Histórico, com botão Imprimir.
- `/api/historico` para os gráficos (série `modulo.serie`, e as das guias Solo e Clima) e `/historico.csv`.
- Envio ao Drive igual ao Sabiá: `tools/drive/Codigo.gs` grava numa planilha por mês e **confere as
  planilhas dos módulos** (`?conferir=1`): linhas por dia de cada pasta nos últimos 14 dias, ao lado do que o
  Ninho registrou. Cartão "Conferência com o Drive" no Histórico. Instalação em `docs/drive.md`.

### Fase 5: gráfico geral e mapa do sítio
- Guia Gráficos: qualquer série de qualquer módulo (umidade do solo, temperatura, chuva, vento, bateria,
  setor regando...), Dia, Semana, Mês, Ano ou Tudo, com ‹ ›. Um quadro por unidade, uma cor por série, e o
  valor de todas no mesmo instante ao passar o dedo (`pagina/grafico-geral.js`).
- Painel do Drive (`tools/painel-drive`): os mesmos gráficos, lidos das planilhas do Ninho, por um link
  ("Somente eu"). `Painel.html` é gerado do mesmo `grafico-geral.js` por `gerar.py`.
- Mapa do sítio no Painel: foto de fundo (diminuída no celular antes de ir para a placa; guardada no
  cartão ou na memória) e um ponto por módulo na cor do estado, arrastado para o lugar dele.

### Fase 6: LoRa e atualizar todos pelo Ninho
- LoRa (SX1262, RadioLib 7.1) opcional (`src/lora.cpp`): sem o rádio ligado o Ninho segue normal. Recebe a
  mesma mensagem de 16 bytes do ESP-NOW e manda as ordens de rega também pelo LoRa. Parâmetros iguais para o
  ecossistema em `comum/firmware/ComumLogica/src/Lora.h` (915 MHz, SF9, 125 kHz). Estado em Ajustes › Módulos.
- Ajustes › Atualizar todos (`src/atualizacao.cpp`): o Ninho baixa das Releases do GitHub o firmware mais
  novo de cada módulo marcado e manda direto para ele (sem guardar), um por vez, esperando cada um voltar;
  o próprio Ninho por último. Mostra a versão de cada um, a data da versão no GitHub e o andamento.

## [0.1] - em desenvolvimento

### Adicionado
- Estrutura do repositório no padrão do Sabiá e do João-de-Barro.
- Base comum (`comum/`): página com a mesma cara do Sabiá (barra lateral, guias embaixo, Ajustes com senha,
  modo demonstração), gráfico Dia/Semana/Mês, rede própria + Wi-Fi da casa, hora, atualizar pelo Wi-Fi e a
  mensagem de rádio de 16 bytes do ecossistema.
- Painel com o resumo de todos os módulos e as guias Solo, Clima e Rega.
- Tabela de módulos (`lib/Central`) e escuta por ESP-NOW.
