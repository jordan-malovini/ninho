# NINHO - embute no firmware a página de cada tipo de módulo (firmware/modulos/*.html).
#
# Roda antes de cada compilação (extra_scripts no platformio.ini). Gera
# include/paginas_modulos.h com cada página compactada (gzip). O Ninho entrega a
# página do módulo em /m/<n>/ direto da memória: a tela de Ajustes abre na hora,
# mesmo com o módulo longe, dormindo ou só no rádio. Para trazer as páginas novas:
# tools/atualizar_paginas_modulos.py.

import gzip
import os

try:
    Import("env")  # noqa: F821 (fornecido pelo PlatformIO)
    PROJETO = env.subst("$PROJECT_DIR")  # noqa: F821
except NameError:
    PROJETO = os.path.dirname(os.path.abspath(__file__))

TIPOS = ["sabia", "sabialite", "bemtevi", "joaodebarro"]
linhas = ["// Gerado por embutir_modulos.py a partir de firmware/modulos/*.html. Nao edite.", "#pragma once",
          "#include <stddef.h>", "#include <stdint.h>", ""]
tabela = []
total = 0
for tipo in TIPOS:
    caminho = os.path.join(PROJETO, "modulos", tipo + ".html")
    dados = gzip.compress(open(caminho, "rb").read(), compresslevel=9, mtime=0) if os.path.exists(caminho) else b""
    nome = "PAGINA_" + tipo.upper()
    linhas.append("static const uint8_t %s[] = {" % nome)
    for i in range(0, len(dados), 24):
        linhas.append("  " + ",".join(str(b) for b in dados[i:i + 24]) + ",")
    linhas.append("  0};")
    tabela.append('  {"%s", %s, %d},' % (tipo, nome, len(dados)))
    total += len(dados)
linhas += ["", "struct PaginaModulo { const char* tipo; const uint8_t* dados; size_t tamanho; };",
           "static const PaginaModulo PAGINAS_MODULOS[] = {"] + tabela + ["};", ""]
texto = "\n".join(linhas)
destino = os.path.join(PROJETO, "include", "paginas_modulos.h")
atual = open(destino, encoding="utf-8").read() if os.path.exists(destino) else None
if atual != texto:
    os.makedirs(os.path.dirname(destino), exist_ok=True)
    open(destino, "w", encoding="utf-8").write(texto)
    print("Paginas dos modulos embutidas: %d KB (gzip)" % (total // 1024))
