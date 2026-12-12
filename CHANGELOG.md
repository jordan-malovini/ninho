# Changelog

## [0.2] - em desenvolvimento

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

## [0.1] - em desenvolvimento

### Adicionado
- Estrutura do repositório no padrão do Sabiá e do João-de-Barro.
- Base comum (`comum/`): página com a mesma cara do Sabiá (barra lateral, guias embaixo, Ajustes com senha,
  modo demonstração), gráfico Dia/Semana/Mês, rede própria + Wi-Fi da casa, hora, atualizar pelo Wi-Fi e a
  mensagem de rádio de 16 bytes do ecossistema.
- Painel com o resumo de todos os módulos e as guias Solo, Clima e Rega.
- Tabela de módulos (`lib/Central`) e escuta por ESP-NOW.
