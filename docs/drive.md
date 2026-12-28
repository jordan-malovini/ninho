# Registro do Ninho no Google Drive

O Ninho junta o registro de todos os módulos e manda para o **mesmo script do sítio** que os módulos usam (um só, para todos): [`comum/drive/Sitio.gs`](../comum/drive/Sitio.gs). Ele grava o resumo do Ninho na pasta `SITIO/NINHO` e serve também para **conferir**, dia a dia, se cada módulo mandou o dele.

## Como funciona

- A cada 10 min (com cartão SD) ou 30 min (só a memória da placa), o Ninho grava uma linha por módulo: `07:30;bemtevi;temperatura=27.4;umidade=64;chuva=3.2`.
- Depois da meia-noite, manda o dia que acabou. Também manda o dia de hoje até a hora, sem marcar como enviado.
- O script grava numa planilha por mês (`NINHO 2026-12`), na pasta `NINHO`, com uma linha por valor: dia, hora, módulo, série e valor.
- O Ninho só considera o dia enviado quando o script responde que gravou. Até lá, tenta de novo por até 60 dias.
- Reenviar o mesmo dia não duplica.

## Instalar o script

Só uma vez para o sítio todo: siga [comum/drive/README.md](../comum/drive/README.md). Se você já instalou para outro módulo, é o mesmo endereço.

## Ligar no Ninho

Em **Ajustes → Nuvem**, cole o endereço, ligue "Enviar ao Google Drive" e salve. Para testar, toque em **Enviar agora**.

## Conferir as planilhas dos módulos

Na guia **Histórico** do Ninho, o cartão "Conferência com o Drive" mostra os últimos 14 dias. Para cada pasta de módulo, aparece quantas linhas chegaram por dia, e ao lado quais módulos o Ninho registrou. Um dia com 0 numa pasta indica que aquele caminho falhou. Por exemplo, o módulo ficou sem Wi-Fi e ainda não mandou; quando voltar, ele manda os dias que faltam.

A mesma tabela fica na aba "Conferência" da planilha do mês. Também dá para rodar a função `conferir` direto no editor do script.

## Painel na web

Para ver os gráficos de todos os módulos longe de casa, instale também o painel do sítio: passo 2 de [comum/drive/README.md](../comum/drive/README.md) (`Painel.gs` e `Painel.html`). Ele usa o mesmo gráfico da guia Gráficos do Ninho e fica em "Somente eu".
