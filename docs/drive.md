# Registro do Ninho no Google Drive

O Ninho junta o registro de todos os módulos e pode mandar para uma planilha no Google Drive. Quem recebe é um pequeno programa (Google Apps Script) na sua conta do Google, de graça: [`tools/drive/Codigo.gs`](../tools/drive/Codigo.gs).

Cada módulo continua mandando o registro completo dele para a pasta dele (`JOAO DE BARRO`, `BEM-TE-VI`, `SABIA`, `SABIA-LITE`). O do Ninho é um resumo de todos, e serve também para **conferir**: o script do Ninho lê as planilhas dos módulos e mostra, dia a dia, se cada um mandou.

## Como funciona

- A cada 10 min (com cartão SD) ou 30 min (só a memória da placa), o Ninho grava uma linha por módulo: `07:30;bemtevi;temperatura=27.4;umidade=64;chuva=3.2`.
- Depois da meia-noite, manda o dia que acabou. Também manda o dia de hoje até a hora, sem marcar como enviado.
- O script grava numa planilha por mês (`NINHO 2026-12`), na pasta `NINHO`, com uma linha por valor: dia, hora, módulo, série e valor.
- O Ninho só considera o dia enviado quando o script responde que gravou. Até lá, tenta de novo por até 60 dias.
- Reenviar o mesmo dia não duplica.

## Instalar o script (uma vez)

Use **a mesma conta do Google** dos módulos, para a conferência conseguir ler as pastas deles.

1. Entre em [script.google.com](https://script.google.com) e clique em **Novo projeto**. Dê o nome `NINHO`.
2. Apague o que estiver no editor e cole o conteúdo de `tools/drive/Codigo.gs`.
3. **Implantar → Nova implantação**, tipo **App da Web**.
4. "Executar como": **Eu**. "Quem pode acessar": **Qualquer pessoa**. Sem isso o Ninho recebe erro 401.
5. **Implantar**, autorize o Drive e as planilhas e copie o **URL do app da Web** (termina em `/exec`).

Abrindo o endereço no navegador deve aparecer `{"ok":true,"servico":"NINHO"}`.

## Ligar no Ninho

Em **Ajustes → Nuvem**, cole o endereço, ligue "Enviar ao Google Drive" e salve. Para testar, toque em **Enviar agora**.

## Conferir as planilhas dos módulos

Na guia **Histórico** do Ninho, o cartão "Conferência com o Drive" mostra os últimos 14 dias. Para cada pasta de módulo, aparece quantas linhas chegaram por dia, e ao lado quais módulos o Ninho registrou. Um dia com 0 numa pasta indica que aquele caminho falhou. Por exemplo, o módulo ficou sem Wi-Fi e ainda não mandou; quando voltar, ele manda os dias que faltam.

A mesma tabela fica na aba "Conferência" da planilha do mês. Também dá para rodar a função `conferir` direto no editor do script.

## Painel na web

Para ver os gráficos de todos os módulos longe de casa, instale também o painel do Drive: [`tools/painel-drive`](../tools/painel-drive/README.md). Ele usa o mesmo gráfico da guia Gráficos do Ninho e fica em "Somente eu".
