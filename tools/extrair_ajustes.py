# Tira da página de cada módulo (firmware/modulos/*.html) a TELA DE AJUSTES dele e gera
# firmware/pagina/ajustes-modulos-gerado.js, que o Ninho inclui na própria página.
#
#     python tools/extrair_ajustes.py
#
# Rode depois de tools/atualizar_paginas_modulos.py (ou de mudar a página de um módulo).
#
# Por quê: em Ajustes, o Ninho mostra os ajustes de cada módulo COMO PARTE DA PÁGINA DELE,
# sobre a cópia guardada no Ninho, e manda pelo Wi-Fi ou pelo rádio. Para não existir um
# segundo formulário para ficar diferente, o código vem da própria página do módulo:
#   - o HTML dos Ajustes;
#   - as funções e constantes de que os Ajustes precisam (achadas sozinhas, de dependência
#     em dependência, entre as declarações do topo do <script>);
#   - o estilo da página, valendo só dentro da área daquele módulo (.ajustes-modulo[data-tipo]).
# O que é da página inteira (abrir menus, sessão, atualizar o painel...) é trocado por
# substitutos que o Ninho passa (ctx), e a busca de elementos ($, $$) fica só na área do módulo.
#
# Precisa que a página escreva as declarações do topo no começo da linha ("function x(",
# "const x =", "let x ="), como as páginas do ecossistema já fazem.

import json
import os
import re
import sys

RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
MODULOS = os.path.join(RAIZ, "firmware", "modulos")
SAIDA = os.path.join(RAIZ, "firmware", "pagina", "ajustes-modulos-gerado.js")

# Nomes que o Ninho passa prontos (ctx): não são tirados da página do módulo.
SUBSTITUTOS = {
    "$", "$$", "estadoApp", "app", "api", "token", "DEMO", "EMBUTIDO", "toast", "confirmar", "enviar", "exigirLogin",
    "marcarSujo", "atualizar", "desenharPainel", "desenharTopo", "desenharSetores", "desenharHistorico",
    "desenharClima", "abrirEntrar", "entrar", "sair", "guardarSessao", "mostrarEntrar", "irPara", "GUIAS",
    "validadores", "preparadores", "registrarGuia", "aoValidarAjustes", "prepararEstado", "endereco",
    "preencherSeAjustes", "abrirStatus", "abrirLigar", "abrirProgramas", "baixarCsv", "topoDaPagina", "demo",
    "demoApi", "demoAjustes", "conexao", "definirTexto",
}

TIPOS = {
    # tipo: (arquivo, de onde vem o HTML, o que o Ninho chama)
    "sabia": ("sabia.html", "gerado", {"desenhar": "desenharAjustes", "validar": "validarRascunho"}),
    "sabialite": ("sabialite.html", "gerado", {"desenhar": "desenharAjustes", "validar": "validarRascunho"}),
    "joaodebarro": ("joaodebarro.html", "formAjustes", {"preencher": "preencherAjustes", "ler": "lerFormulario"}),
    "bemtevi": ("bemtevi.html", "formAjustes", {"preencher": "preencherAjustes", "ler": "lerFormulario"}),
}

INICIO = re.compile(r"^(?:async\s+)?function\s+([A-Za-z_$][\w$]*)\s*\(|^(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=")
NOVA_SENTENCA = re.compile(r"^[A-Za-z_$/(\[]")
IDENT = re.compile(r"[A-Za-z_$][\w$]*")


def declaracoes(script):
    """Declarações do topo: nome -> texto. Uma termina onde começa a próxima sentença do topo."""
    linhas = script.split("\n")
    decl, atual, nome = {}, [], None
    for linha in linhas + ["//fim"]:
        if NOVA_SENTENCA.match(linha):
            if nome:
                decl[nome] = "\n".join(atual).rstrip()
            m = INICIO.match(linha)
            nome = (m.group(1) or m.group(2)) if m else None
            atual = [linha]
        else:
            atual.append(linha)
    return decl


def precisa(decl, entradas):
    """As declarações de que as entradas dependem, de dependência em dependência, na ordem da página."""
    vistos, fila = set(), list(entradas)
    while fila:
        n = fila.pop()
        if n in vistos or n not in decl or n in SUBSTITUTOS:
            continue
        vistos.add(n)
        corpo = re.sub(r"//[^\n]*", "", decl[n])
        for ident in set(IDENT.findall(corpo)):
            if ident in decl and ident not in vistos:
                fila.append(ident)
    return [n for n in decl if n in vistos]


def bloco_div(html, ident):
    """O conteúdo do <div id="ident" ...> (com as <div> de dentro equilibradas)."""
    i = html.index('id="%s"' % ident)
    ini = html.index(">", i) + 1
    nivel, k = 1, ini
    while nivel:
        a, f = html.find("<div", k), html.find("</div>", k)
        if a != -1 and a < f:
            nivel, k = nivel + 1, a + 4
        else:
            nivel, k = nivel - 1, f + 6
    return html[ini:k - 6]


def css_na_area(css, area):
    """Prefixa cada seletor com a área do módulo (as @media continuam valendo)."""
    css = re.sub(r"/\*.*?\*/", "", css, flags=re.S)
    saida, k = [], 0
    while k < len(css):
        a = css.find("{", k)
        if a == -1:
            break
        seletor = css[k:a].strip()
        if seletor.startswith("@media") or seletor.startswith("@supports"):
            nivel, f = 1, a + 1
            while nivel:
                if css[f] == "{":
                    nivel += 1
                elif css[f] == "}":
                    nivel -= 1
                f += 1
            saida.append(seletor + "{" + css_na_area(css[a + 1:f - 1], area) + "}")
            k = f
            continue
        f = css.find("}", a)
        corpo = css[a + 1:f]
        if seletor.startswith("@"):
            k = f + 1
            continue
        partes = []
        for s in seletor.split(","):
            s = s.strip()
            if s in (":root", "html", "body", "*"):
                partes.append(area)
            elif s.startswith(("html ", "body ")):
                partes.append(area + " " + s.split(" ", 1)[1])
            else:
                partes.append(area + " " + s)
        saida.append(",".join(partes) + "{" + corpo + "}")
        k = f + 1
    return "".join(saida)


def gerar(tipo, arquivo, fonte_html, entradas):
    html = open(os.path.join(MODULOS, arquivo), encoding="utf-8").read()
    script = html[html.index("<script>") + 8:html.rindex("</script>")]
    css = html[html.index("<style>") + 7:html.index("</style>")]
    decl = declaracoes(script)
    faltam = [e for e in entradas.values() if e not in decl]
    if faltam:
        sys.exit("%s: a pagina nao tem %s" % (arquivo, ", ".join(faltam)))
    nomes = precisa(decl, entradas.values())
    corpo = "\n".join(decl[n] for n in nomes)
    marcacao = "" if fonte_html == "gerado" else bloco_div(html, fonte_html)
    area = '.ajustes-modulo[data-tipo="%s"]' % tipo
    # Variáveis livres que a página usa e o Ninho não passa: viram undefined (sem quebrar)
    livres = sorted(set(IDENT.findall(re.sub(r"//[^\n]*", "", corpo))) & (SUBSTITUTOS - {"$", "$$"}))
    return """
// ---- %(tipo)s: de firmware/modulos/%(arquivo)s (%(n)d declarações)
AJUSTES_DOS_MODULOS[%(tipo_js)s] = {
  css: %(css)s,
  html: %(html)s,
  criar(raiz, ctx) {
    const $ = (s, el) => s && s[0] !== "#" && s[0] !== "." && s[0] !== "[" && !/[ >:]/.test(s) && !el
      ? raiz.querySelector("#" + CSS.escape(s)) || (el || raiz).querySelector(s) : (el || raiz).querySelector(s);
    const $$ = (s, el) => [...(el || raiz).querySelectorAll(s)];
    const {%(livres)s} = ctx;
%(corpo)s
    return {%(entradas)s};
  }
};
""" % {"tipo": tipo, "arquivo": arquivo, "n": len(nomes), "tipo_js": json.dumps(tipo), "css": json.dumps(css_na_area(css, area)),
       "html": json.dumps(marcacao), "livres": ", ".join(livres), "corpo": corpo,
       "entradas": ", ".join("%s: %s" % (k, v) for k, v in entradas.items())}


partes = ["""/* =====================================================================
   GERADO por tools/extrair_ajustes.py a partir de firmware/modulos/*.html. Não edite:
   mude a página do módulo e rode a ferramenta de novo.
   A tela de Ajustes de cada tipo de módulo, para o Ninho mostrar como parte da página dele
   (ajustes-modulos.js): AJUSTES_DOS_MODULOS[tipo].criar(raiz, ctx).
   ===================================================================== */
const AJUSTES_DOS_MODULOS = {};"""]
for tipo, (arquivo, fonte, entradas) in TIPOS.items():
    if not os.path.exists(os.path.join(MODULOS, arquivo)):
        print("%-12s sem %s" % (tipo, arquivo))
        continue
    partes.append(gerar(tipo, arquivo, fonte, entradas))
    print("%-12s ok" % tipo)
open(SAIDA, "w", encoding="utf-8").write("\n".join(partes))
print("Gerado: %s (%d KB)" % (os.path.relpath(SAIDA, RAIZ), os.path.getsize(SAIDA) // 1024))
