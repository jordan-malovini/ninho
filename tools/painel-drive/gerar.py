#!/usr/bin/env python3
"""Gera o Painel.html do Apps Script com o mesmo gráfico geral da página do Ninho
(firmware/pagina/grafico-geral.js) e o mesmo visual (comum/pagina/base.css). Não edite o Painel.html à mão."""
from pathlib import Path

aqui = Path(__file__).resolve().parent
raiz = aqui.parent.parent
css = (raiz / "comum/pagina/base.css").read_text(encoding="utf-8") + (raiz / "firmware/pagina/modulo.css").read_text(encoding="utf-8")
grafico = (raiz / "firmware/pagina/grafico-geral.js").read_text(encoding="utf-8")

html = """<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<base target="_top">
<title>Ninho</title>
<style>
%s
body{padding:16px}
.app-drive{max-width:1100px;margin:0 auto;display:flex;flex-direction:column;gap:12px}
</style>
</head>
<body>
<div class="app-drive">
  <header class="topo"><div><h2 class="titulo-pagina">Ninho</h2><p class="suave pequeno">Gráficos de todos os módulos, lidos do Drive</p></div>
    <span class="chip" id="chip"><span class="ponto"></span><span id="chipTexto">Lendo o Drive…</span></span></header>
  <div id="graficosGeral" style="display:flex;flex-direction:column;gap:12px"></div>
</div>
<script>
"use strict";
// O mínimo da página do Ninho que o gráfico usa
const $ = id => document.getElementById(id);
const texto = v => String(v == null ? "" : v).replace(/[&<>"]/g, c => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;"}[c]));
const num = (v, casas = 0) => Number(v).toLocaleString("pt-BR", {minimumFractionDigits: casas, maximumFractionDigits: casas});
%s

const TIPOS_HOST = [["sabialite", "Sabiá Lite"], ["sabia", "Sabiá"], ["bemtevi", "Bem-te-vi"], ["joaodebarro", "João-de-Barro"]];
const periodos = new Map();
const chamar = (fn, ...args) => new Promise((ok, falha) => google.script.run.withSuccessHandler(ok).withFailureHandler(falha)[fn](...args));
function tipoDoHost(host) {
  const r = /^radio-(\\w+)-/.exec(host);
  if (r) return {solo: "joaodebarro", clima: "bemtevi", rega: "sabialite"}[r[1]] || "outro";
  const t = TIPOS_HOST.find(([k]) => host.startsWith(k));
  return t ? t[0] : "outro";
}
chamar("lista").then(chaves => {
  const series = chaves.map(chave => {
    const [host, s] = chave.split(".");
    const conhecida = (SERIES_POR_TIPO[tipoDoHost(host)] || []).find(x => x[0] === s);
    return {chave, modulo: host, rotulo: conhecida ? conhecida[1] : s, unidade: conhecida ? conhecida[2] : s};
  });
  $("chipTexto").textContent = "Drive";
  const g = criarGraficoGeral($("graficosGeral"), {
    series: () => series,
    buscar: (chave, t0, t1) => {
      const k = t0 + "|" + t1;
      if (!periodos.has(k)) periodos.set(k, chamar("dados", t0, t1));
      return periodos.get(k).then(d => d[chave] || []);
    },
    agora: () => Math.floor(Date.now() / 1000),
    guardar: "ninho_drive_graficos"
  });
  g.desenhar();
}).catch(e => { $("chip").className = "chip erro"; $("chipTexto").textContent = "Não leu o Drive: " + e.message; });
</script>
</body>
</html>
""" % (css, grafico)
(aqui / "Painel.html").write_text(html, encoding="utf-8")
print("Painel.html gerado (%d bytes)" % len(html.encode("utf-8")))
