# Traz a página de cada módulo (firmware/data/index.html da main de cada repositório)
# para firmware/modulos/, de onde ela vai embutida no firmware do Ninho.
#
#     python tools/atualizar_paginas_modulos.py
#
# Por quê: em Ajustes, o Ninho mostra a tela de Ajustes do próprio módulo (a mesma da
# página dele) direto da memória, na hora, mesmo com o módulo longe, dormindo ou só no
# rádio. Rode depois de mudar a página de algum módulo e faça o commit do Ninho.

import os
import sys
import urllib.request

REPOS = {"sabia": "sabia", "sabialite": "sabia-lite", "bemtevi": "bem-te-vi", "joaodebarro": "joao-de-barro"}
RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DESTINO = os.path.join(RAIZ, "firmware", "modulos")
os.makedirs(DESTINO, exist_ok=True)

for tipo, repo in REPOS.items():
    url = "https://raw.githubusercontent.com/jordan-malovini/%s/main/firmware/data/index.html" % repo
    try:
        dados = urllib.request.urlopen(url, timeout=30).read()
    except Exception as e:  # noqa: BLE001
        print("%-12s nao baixou (%s): fica a copia atual" % (tipo, e))
        continue
    if b"EMBUTIDO" not in dados:
        print("%-12s a pagina da main ainda nao tem o modo ?embutido: fica a copia atual" % tipo)
        continue
    caminho = os.path.join(DESTINO, tipo + ".html")
    antes = open(caminho, "rb").read() if os.path.exists(caminho) else b""
    open(caminho, "wb").write(dados)
    print("%-12s %s (%d KB)" % (tipo, "igual" if antes == dados else "atualizada", len(dados) // 1024))
print("Confira com git diff e faca o commit.")
sys.exit(0)
