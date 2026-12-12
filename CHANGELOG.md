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

## [0.1] - em desenvolvimento

### Adicionado
- Estrutura do repositório no padrão do Sabiá e do João-de-Barro.
- Base comum (`comum/`): página com a mesma cara do Sabiá (barra lateral, guias embaixo, Ajustes com senha,
  modo demonstração), gráfico Dia/Semana/Mês, rede própria + Wi-Fi da casa, hora, atualizar pelo Wi-Fi e a
  mensagem de rádio de 16 bytes do ecossistema.
- Painel com o resumo de todos os módulos e as guias Solo, Clima e Rega.
- Tabela de módulos (`lib/Central`) e escuta por ESP-NOW.
