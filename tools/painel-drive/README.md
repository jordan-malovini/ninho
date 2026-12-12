# Painel na web, direto do Drive

Os mesmos gráficos da guia **Gráficos** do Ninho, abertos por um link no celular ou no computador, mesmo longe de casa. A página lê as planilhas `NINHO AAAA-MM` da pasta `NINHO`, que o script de `tools/drive` grava.

## Instalar (uma vez)

Use a **mesma conta do Google** que recebe os dados do Ninho.

1. Em [script.google.com](https://script.google.com), clique em **Novo projeto** e dê o nome `NINHO Painel`. É um projeto separado do que recebe os dados.
2. No `Código.gs`, apague tudo e cole o conteúdo de `Codigo.gs`.
3. Clique no **+** ao lado de "Arquivos", escolha **HTML** e dê o nome `Painel` (sem `.html`). Apague tudo e cole o conteúdo de `Painel.html`.
4. **Implantar → Nova implantação → App da Web**. "Executar como": **Eu**. "Quem pode acessar": **Somente eu**.
5. Autorize e abra o URL do app da Web. Para ter o link à mão, cole esse endereço na guia Gráficos do Ninho, no campo "Endereço do painel do Drive".

## Cuidados

- Deixe em **Somente eu**: com "Qualquer pessoa", quem tivesse o link veria os dados. (O script que **recebe**, em `tools/drive`, é o que fica em "Qualquer pessoa".)
- Se o navegador tiver várias contas do Google e a página não abrir, use uma janela só com a conta do projeto.
- `Painel.html` é gerado: mude `firmware/pagina/grafico-geral.js` e rode `python tools/painel-drive/gerar.py`.
