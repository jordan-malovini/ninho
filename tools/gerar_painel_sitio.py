#!/usr/bin/env python3
"""Gera comum/drive/Painel.html, a página do painel único do Drive (Painel.gs), com o mesmo
visual (comum/pagina/base.css + modulo.css) e o mesmo gráfico geral (firmware/pagina/grafico-geral.js)
das páginas dos módulos. Não edite o Painel.html à mão: mude a página e rode de novo.

    python tools/gerar_painel_sitio.py
"""
from pathlib import Path

raiz = Path(__file__).resolve().parent.parent
css = (raiz / "comum/pagina/base.css").read_text(encoding="utf-8") + (raiz / "firmware/pagina/modulo.css").read_text(encoding="utf-8")
grafico = (raiz / "firmware/pagina/grafico-geral.js").read_text(encoding="utf-8")

html = r"""<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<base target="_top">
<title>Sítio</title>
<style>
%(css)s
body{padding:16px}
.app-drive{max-width:1100px;margin:0 auto;display:flex;flex-direction:column;gap:12px}
.abas-drive{display:flex;flex-wrap:wrap;gap:8px}
.abas-drive button{border:1px solid var(--trilho);background:var(--cartao);border-radius:999px;padding:8px 16px;font:inherit;cursor:pointer}
.abas-drive button.ativo{background:var(--chip);color:var(--destaque-escuro);border-color:transparent;font-weight:600}
.resumo-drive{display:grid;grid-template-columns:repeat(auto-fill,minmax(210px,1fr));gap:12px}
.resumo-drive .valor{font-size:26px;font-weight:600;margin:4px 0}
.resumo-drive .valor span{font-size:14px;color:var(--suave);margin-left:2px}
.tabela-regas{width:100%%;border-collapse:collapse;font-size:14px}
.tabela-regas th,.tabela-regas td{text-align:left;padding:6px 8px;border-bottom:1px solid var(--trilho)}
.tabela-regas td.n{text-align:right;font-variant-numeric:tabular-nums}
.totais-regas{display:flex;flex-wrap:wrap;gap:8px;margin:8px 0}
</style>
</head>
<body>
<div class="app-drive">
  <header class="topo"><div><h2 class="titulo-pagina">Sítio</h2><p class="suave pequeno">Todos os módulos, lidos do Google Drive</p></div>
    <span class="chip" id="chip"><span class="ponto"></span><span id="chipTexto">Lendo o Drive…</span></span></header>
  <div class="abas-drive" id="abas"></div>
  <div class="resumo-drive" id="resumo"></div>
  <div class="cartao oculto" id="cartaoRegas"><p class="titulo-secao">Regas dos últimos 7 dias</p><div class="totais-regas" id="totaisRegas"></div>
    <div style="overflow:auto;max-height:340px"><table class="tabela-regas"><thead><tr><th>Dia</th><th>Hora</th><th>Módulo</th><th>Setor</th><th style="text-align:right">Minutos</th></tr></thead><tbody id="linhasRegas"></tbody></table></div></div>
  <div id="graficosGeral" style="display:flex;flex-direction:column;gap:12px"></div>
</div>
<script>
"use strict";
// O mínimo das páginas que o gráfico usa
const $ = id => document.getElementById(id);
const texto = v => String(v == null ? "" : v).replace(/[&<>"]/g, c => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;"}[c]));
const num = (v, casas = 0) => Number(v).toLocaleString("pt-BR", {minimumFractionDigits: casas, maximumFractionDigits: casas});
%(grafico)s

const chamar = (fn, ...args) => new Promise((ok, falha) => google.script.run.withSuccessHandler(ok).withFailureHandler(falha)[fn](...args));
// As abas: cada uma é um painel (o do Bem-te-vi mostra também o solo, como combinado)
const ABAS = [
  {id: "tudo", nome: "Tudo", tipos: null},
  {id: "clima", nome: "Bem-te-vi", tipos: ["bemtevi", "joaodebarro"]},
  {id: "rega", nome: "Sabiá Lite", tipos: ["sabialite", "sabia"]},
  {id: "solo", nome: "Solo", tipos: ["joaodebarro"]},
  {id: "ninho", nome: "Ninho", tipos: ["ninho"]}
];
const NOMES_TIPO = {bemtevi: "Bem-te-vi", sabialite: "Sabiá Lite", sabia: "Sabiá", joaodebarro: "João-de-Barro", ninho: "Ninho"};
const UNID = {temp_max: "°C", temp_min: "°C", umidade: "%%", chuva: "mm", vento: "m/s", rajada: "m/s", pressao: "hPa", luz: "lux", bateria: "mV"};
const ROT = {temp_max: "Máx.", temp_min: "Mín.", umidade: "Umidade", chuva: "Chuva hoje", vento: "Vento", rajada: "Rajada", pressao: "Pressão", luz: "Luz", bateria: "Bateria", rega: "Última rega"};
const periodos = new Map();
let INICIO = null, aba = "tudo";

function haQuanto(t) {
  const s = Date.now() / 1000 - t;
  if (s < 5400) return "há " + Math.max(1, Math.round(s / 60)) + " min";
  if (s < 172800) return "há " + Math.round(s / 3600) + " h";
  return "há " + Math.round(s / 86400) + " dias";
}
const dataHora = t => { const d = new Date(t * 1000); return [d.toLocaleDateString("pt-BR", {day: "2-digit", month: "2-digit"}), d.toLocaleTimeString("pt-BR", {hour: "2-digit", minute: "2-digit"})]; };
const tiposDaAba = () => (ABAS.find(a => a.id === aba) || ABAS[0]).tipos;
const naAba = tipo => !tiposDaAba() || tiposDaAba().includes(tipo);

function desenharAbas() {
  const tem = new Set(INICIO.series.map(s => s.tipo));
  const visiveis = ABAS.filter(a => !a.tipos || a.tipos.some(t => tem.has(t)) && (a.id !== "clima" || tem.has("bemtevi")) && (a.id !== "rega" || tem.has("sabialite") || tem.has("sabia")));
  $("abas").innerHTML = visiveis.length > 2 ? visiveis.map(a => `<button type="button" data-aba="${a.id}" class="${a.id === aba ? "ativo" : ""}">${a.nome}</button>`).join("") : "";
}

function desenharResumo() {
  const ms = Object.entries(INICIO.ultimos).filter(([, u]) => naAba(u.tipo));
  $("resumo").innerHTML = ms.map(([nome, u]) => {
    const vals = Object.entries(u.valores).filter(([, v]) => v !== null && v !== undefined);
    const prim = vals.find(([k]) => k === "umidade" && u.tipo === "joaodebarro") || vals.find(([k]) => k === "temp_max") || vals[0];
    return `<div class="cartao"><div class="linha"><span class="suave">${texto(nome)}</span><span class="suave pequeno">${NOMES_TIPO[u.tipo] || u.tipo}</span></div>
      ${prim ? `<div class="valor">${typeof prim[1] === "number" ? num(prim[1], prim[1] %% 1 ? 1 : 0) : texto(prim[1])}<span>${UNID[prim[0]] || ""}</span></div>` : ""}
      <p class="suave pequeno">${vals.filter(v => v !== prim).slice(0, 3).map(([k, v]) => (ROT[k] || k) + " " + (typeof v === "number" ? num(v, v %% 1 ? 1 : 0) + " " + (UNID[k] || "") : texto(v))).join(" · ")}</p>
      <p class="suave pequeno">${haQuanto(u.t)}</p></div>`;
  }).join("");
}

function desenharRegas() {
  const rs = INICIO.regas.filter(() => naAba("sabialite") || naAba("sabia"));
  $("cartaoRegas").classList.toggle("oculto", !rs.length);
  if (!rs.length) return;
  const tot = {};
  rs.forEach(([, m, s, min]) => { const k = m + " · setor " + s; tot[k] = (tot[k] || 0) + min; });
  $("totaisRegas").innerHTML = Object.entries(tot).sort().map(([k, v]) => `<span class="selo">${texto(k)}: ${num(v, v < 10 ? 1 : 0)} min</span>`).join("");
  $("linhasRegas").innerHTML = rs.map(([t, m, s, min]) => { const [d, h] = dataHora(t); return `<tr><td>${d}</td><td>${h}</td><td>${texto(m)}</td><td>${s}</td><td class="n">${num(min, min < 10 ? 1 : 0)}</td></tr>`; }).join("");
}

function desenharGrafico() {
  // Uma caixa nova a cada aba: o gráfico da aba anterior, se ainda estiver lendo, escreve na velha
  $("graficosGeral").innerHTML = "";
  const caixa = document.createElement("div");
  caixa.style.cssText = "display:flex;flex-direction:column;gap:12px";
  $("graficosGeral").appendChild(caixa);
  const series = INICIO.series.filter(s => naAba(s.tipo)).map(s => Object.assign({}, s, {unidade: s.unidade || s.rotulo}));
  const g = criarGraficoGeral(caixa, {
    series: () => series,
    buscar: (chave, t0, t1) => {
      const k = t0 + "|" + t1;
      if (!periodos.has(k)) periodos.set(k, chamar("dados", t0, t1));
      return periodos.get(k).then(d => d[chave] || []);
    },
    agora: () => Math.floor(Date.now() / 1000),
    guardar: "sitio_drive_" + aba
  });
  g.desenhar();
}

function desenhar() { desenharAbas(); desenharResumo(); desenharRegas(); desenharGrafico(); }
$("abas").addEventListener("click", ev => { const b = ev.target.closest("[data-aba]"); if (b) { aba = b.dataset.aba; desenhar(); } });

chamar("inicio").then(r => {
  INICIO = r;
  $("chipTexto").textContent = "Drive";
  if (!r.series.length) { $("graficosGeral").innerHTML = `<div class="cartao"><p class="suave">Nenhum dado no Drive ainda. Confira se os módulos têm o endereço do script em Ajustes › Nuvem.</p></div>`; return; }
  desenhar();
}).catch(e => { $("chip").className = "chip erro"; $("chipTexto").textContent = "Não leu o Drive: " + e.message; });
</script>
</body>
</html>
""" % {"css": css, "grafico": grafico}
destino = raiz / "comum/drive/Painel.html"
destino.write_text(html, encoding="utf-8")
print("Gerado: %s (%d KB)" % (destino.relative_to(raiz), len(html.encode("utf-8")) // 1024))
