/* =====================================================================
   GRÁFICO GERAL do Ninho: várias séries de vários módulos, Dia, Semana, Mês, Ano ou Tudo.
   Um quadro por unidade (%, °C, mm...), as linhas de cada série com uma cor, e ao passar
   o dedo aparece o valor de todas no mesmo instante.
   Serve na página do Ninho (dados do /api/historico) e no painel do Drive
   (comum/drive/Painel.gs, dados das planilhas): quem usa passa buscar() e series().
     criarGraficoGeral(raiz, {
       series: () => [{chave: "bemtevi.temperatura", modulo: "Estação", rotulo: "Temperatura", unidade: "°C"}],
       buscar: async (chave, t0, t1) => [[tempo, valor], ...],
       agora: () => segundos,
       guardar: "ninho_graficos"   // onde lembrar as séries escolhidas (localStorage)
     })
   ===================================================================== */
const CORES_GRAFICO = ["#2F6B4F", "#2B6CA3", "#B7791F", "#B42318", "#6B4FA0", "#1F8A8A", "#8A5A2B", "#C2185B"];
const NOMES_UNIDADE = {"%": "Umidade (%)", "°C": "Temperatura (°C)", mm: "Chuva (mm)", "m/s": "Vento (m/s)", mV: "Bateria (mV)",
  hPa: "Pressão (hPa)", lux: "Luz (lux)", setor: "Rega (setor regando)"};
const SERIES_POR_TIPO = {
  joaodebarro: [["umidade", "Umidade do solo", "%"], ["bateria_mv", "Bateria", "mV"]],
  bemtevi: [["temperatura", "Temperatura", "°C"], ["umidade", "Umidade do ar", "%"], ["chuva", "Chuva do dia", "mm"],
    ["vento", "Vento", "m/s"], ["rajada", "Rajada", "m/s"], ["pressao", "Pressão", "hPa"], ["luz", "Luz", "lux"],
    ["raio", "Raios (distância)", "km"], ["raios", "Raios no dia", "raios"]],
  sabia: [["setor", "Setor regando", "setor"], ["temperatura", "Temperatura", "°C"], ["umidade", "Umidade do ar", "%"], ["chuva", "Chuva do dia", "mm"], ["vento", "Vento", "m/s"]],
  sabialite: [["setor", "Setor regando", "setor"]]
};

function criarGraficoGeral(raiz, op) {
  const g = {periodo: "semana", desloc: 0, cache: new Map(), escolhidas: null, dados: []};
  try { g.escolhidas = JSON.parse(localStorage.getItem(op.guardar) || "null"); } catch (e) {}
  raiz.innerHTML = `
    <div class="cartao"><p class="titulo-secao" style="margin-bottom:8px">O que mostrar</p><div class="escolha-series" data-escolha></div></div>
    <div class="controles">
      <div class="periodos">${[["dia", "Dia"], ["semana", "Semana"], ["mes", "Mês"], ["ano", "Ano"], ["tudo", "Tudo"]].map(([p, n]) => `<button type="button" data-p="${p}">${n}</button>`).join("")}</div>
      <div class="navegar"><button type="button" data-antes aria-label="Período anterior">‹</button><span data-rotulo></span><button type="button" data-depois aria-label="Próximo período">›</button></div>
    </div>
    <div data-quadros style="display:flex;flex-direction:column;gap:12px"></div>`;
  const q = s => raiz.querySelector(s);
  const DURACAO = {dia: 1, semana: 7, mes: 30, ano: 365};

  function periodo() {
    const agora = op.agora();
    if (g.periodo === "tudo") return {t0: 1704067200, t1: agora, rotulo: "Tudo"};
    const meia = new Date(agora * 1000); meia.setHours(0, 0, 0, 0);
    const fim = meia.getTime() / 1000 + 86400 + g.desloc * DURACAO[g.periodo] * 86400;
    const t0 = fim - DURACAO[g.periodo] * 86400;
    const f = t => new Date(t * 1000).toLocaleDateString("pt-BR", {day: "numeric", month: "short"}).replace(".", "");
    const rotulo = g.periodo === "dia" ? (g.desloc === 0 ? "Hoje" : g.desloc === -1 ? "Ontem" : f(t0)) :
      g.desloc === 0 ? "Últimos " + DURACAO[g.periodo] + " dias" : f(t0) + " a " + f(fim - 1);
    return {t0, t1: Math.min(fim, agora + 60), rotulo};
  }

  function series() { return op.series(); }
  function escolhidas() {
    const todas = series();
    if (!g.escolhidas) {
      const preferidas = todas.filter(s => /umidade do solo|temperatura|chuva/i.test(s.rotulo));
      g.escolhidas = (preferidas.length ? preferidas : todas).slice(0, 6).map(s => s.chave);
    }
    return todas.filter(s => g.escolhidas.includes(s.chave));
  }

  g.desenharEscolha = () => {
    const porModulo = {};
    for (const s of series()) (porModulo[s.modulo] = porModulo[s.modulo] || []).push(s);
    const html = Object.keys(porModulo).map(m => `<div class="linha-series"><span class="suave pequeno">${texto(m)}</span><span>${porModulo[m].map(s =>
      `<button type="button" class="chip-serie${g.escolhidas && g.escolhidas.includes(s.chave) ? " ativo" : ""}" data-serie="${texto(s.chave)}">${texto(s.rotulo)}</button>`).join("")}</span></div>`).join("")
      || `<p class="suave">Nenhum módulo com registro ainda.</p>`;
    if (q("[data-escolha]").innerHTML !== html) q("[data-escolha]").innerHTML = html;
  };

  async function pontos(chave, t0, t1) {
    const k = chave + "|" + t0 + "|" + t1;
    if (!g.cache.has(k)) g.cache.set(k, op.buscar(chave, t0, t1).catch(() => []));
    return g.cache.get(k);
  }

  g.desenhar = async () => {
    escolhidas();
    g.desenharEscolha();
    const per = periodo();
    raiz.querySelectorAll(".periodos button").forEach(b => b.classList.toggle("ativo", b.dataset.p === g.periodo));
    q("[data-rotulo]").textContent = per.rotulo;
    q("[data-depois]").disabled = g.desloc >= 0 || g.periodo === "tudo";
    q("[data-antes]").disabled = g.periodo === "tudo";
    const lista = escolhidas();
    if (!lista.length) { q("[data-quadros]").innerHTML = `<div class="cartao"><p class="suave">Escolha acima o que mostrar.</p></div>`; return; }
    const dados = await Promise.all(lista.map((s, k) => pontos(s.chave, per.t0, per.t1).then(p => ({s, cor: CORES_GRAFICO[k % CORES_GRAFICO.length], p}))));
    if (periodo().t0 !== per.t0) return;  // a pessoa já mudou de período
    g.dados = dados;
    g.per = per;
    const unidades = [...new Set(dados.map(d => d.s.unidade))];
    q("[data-quadros]").innerHTML = unidades.map(u => `<div class="cartao grafico" data-unidade="${texto(u)}">
      <div class="linha" style="margin-bottom:6px"><h3 class="titulo-secao">${texto(NOMES_UNIDADE[u] || u)}</h3>
        <div class="legenda" style="margin:0">${dados.filter(d => d.s.unidade === u).map(d => `<span><i style="background:${d.cor}"></i>${texto(d.s.modulo)} · ${texto(d.s.rotulo)}</span>`).join("")}</div></div>
      <div data-svg></div><p class="dica suave pequeno">&nbsp;</p></div>`).join("");
    unidades.forEach(u => desenharQuadro(u));
  };

  function desenharQuadro(u) {
    const caixa = q(`[data-unidade="${CSS.escape(u)}"]`);
    const ds = g.dados.filter(d => d.s.unidade === u);
    const W = Math.max(300, caixa.querySelector("[data-svg]").clientWidth || 600), H = 170, E = 38, B = 22, T = 8;
    const {t0, t1} = g.per;
    let min = Infinity, max = -Infinity;
    ds.forEach(d => d.p.forEach(([, v]) => { min = Math.min(min, v); max = Math.max(max, v); }));
    if (u === "%") { min = 0; max = 100; }
    if (!isFinite(min)) { min = 0; max = 1; }
    if (u === "mm" || u === "setor" || u === "m/s" || u === "lux") min = Math.min(0, min);
    if (max - min < 1e-6) { max += 1; min -= u === "setor" ? 0 : 1; }
    const folga = (max - min) * 0.08;
    if (u !== "%") { max += folga; if (min !== 0) min -= folga; }
    const X = t => E + (t - t0) / (t1 - t0) * (W - E - 6), Y = v => T + (1 - (v - min) / (max - min)) * (H - T - B);
    const marcas = [0, 0.25, 0.5, 0.75, 1].map(f => min + f * (max - min));
    const casas = max - min < 10 ? 1 : 0;
    let svg = `<svg viewBox="0 0 ${W} ${H}" role="img">`;
    svg += marcas.map(v => `<line x1="${E}" x2="${W - 6}" y1="${Y(v)}" y2="${Y(v)}" stroke="var(--trilho)"/><text x="${E - 6}" y="${Y(v) + 4}" text-anchor="end" font-size="11" fill="var(--suave)">${num(v, casas)}</text>`).join("");
    // marcas de tempo
    const dur = t1 - t0, passo = dur <= 2 * 86400 ? 6 * 3600 : dur <= 40 * 86400 ? 86400 * Math.ceil(dur / 86400 / 8) : 86400 * 30 * Math.ceil(dur / 86400 / 30 / 8);
    const inicio = new Date(t0 * 1000); inicio.setHours(0, 0, 0, 0);
    for (let t = inicio.getTime() / 1000; t <= t1; t += passo) {
      if (t < t0) continue;
      const d = new Date(t * 1000);
      const r = dur <= 2 * 86400 ? d.getHours() + "h" : d.getDate() + "/" + (d.getMonth() + 1);
      svg += `<line x1="${X(t)}" x2="${X(t)}" y1="${T}" y2="${H - B}" stroke="var(--trilho)" stroke-dasharray="2 3"/><text x="${X(t)}" y="${H - 6}" text-anchor="middle" font-size="11" fill="var(--suave)">${r}</text>`;
    }
    for (const d of ds) {
      if (!d.p.length) continue;
      let caminho = "", antes = null, pontos = "";
      const limite = Math.max(3 * 3600, dur / 40);
      d.p.forEach(([t, v], i) => {
        const salto = antes && t - antes[0] > limite;  // buraco no registro: não liga os pontos
        if (u === "setor" && antes && !salto) caminho += `L${X(t).toFixed(1)},${Y(antes[1]).toFixed(1)}`;
        caminho += (caminho && !salto ? "L" : "M") + X(t).toFixed(1) + "," + Y(v).toFixed(1);
        // Ponto sozinho (sem vizinho perto dos dois lados): vira uma bolinha, senão não aparece
        const prox = d.p[i + 1];
        if ((!antes || salto) && (!prox || prox[0] - t > limite)) pontos += `<circle cx="${X(t).toFixed(1)}" cy="${Y(v).toFixed(1)}" r="3.5" fill="${d.cor}"/>`;
        antes = [t, v];
      });
      svg += `<path d="${caminho}" fill="none" stroke="${d.cor}" stroke-width="2" stroke-linejoin="round"/>${pontos}`;
    }
    svg += `<line data-cursor x1="0" x2="0" y1="${T}" y2="${H - B}" stroke="var(--texto)" stroke-width="1" opacity="0"/></svg>`;
    caixa.querySelector("[data-svg]").innerHTML = svg;
    const el = caixa.querySelector("svg");
    el.onpointermove = ev => {
      const r = el.getBoundingClientRect();
      const t = t0 + ((ev.clientX - r.left) * W / r.width - E) / (W - E - 6) * (t1 - t0);
      if (t < t0 || t > t1) return;
      raiz.querySelectorAll("[data-unidade]").forEach(c => mostrarValores(c, t));
    };
    el.onpointerleave = () => raiz.querySelectorAll("[data-unidade]").forEach(c => {
      c.querySelector("[data-cursor]").setAttribute("opacity", 0); c.querySelector(".dica").innerHTML = "&nbsp;";
    });
    caixa._X = X;
  }

  function mostrarValores(caixa, t) {
    const u = caixa.dataset.unidade;
    const ds = g.dados.filter(d => d.s.unidade === u);
    const partes = ds.map(d => {
      let melhor = null;
      for (const p of d.p) if (!melhor || Math.abs(p[0] - t) < Math.abs(melhor[0] - t)) melhor = p;
      if (!melhor || Math.abs(melhor[0] - t) > Math.max(3 * 3600, (g.per.t1 - g.per.t0) / 40)) return "";
      return `<b style="color:${d.cor}">${texto(d.s.modulo)}</b> ${num(melhor[1], u === "setor" ? 0 : 1)} ${u === "setor" ? "" : texto(u)}`;
    }).filter(Boolean);
    const quando = new Date(t * 1000).toLocaleString("pt-BR", {day: "numeric", month: "numeric", hour: "2-digit", minute: "2-digit"});
    caixa.querySelector(".dica").innerHTML = quando + (partes.length ? " · " + partes.join(" · ") : " · sem registro");
    const cursor = caixa.querySelector("[data-cursor]");
    if (caixa._X) { cursor.setAttribute("x1", caixa._X(t)); cursor.setAttribute("x2", caixa._X(t)); cursor.setAttribute("opacity", 0.35); }
  }

  q("[data-escolha]").onclick = ev => {
    const b = ev.target.closest("[data-serie]");
    if (!b) return;
    const k = b.dataset.serie;
    g.escolhidas = g.escolhidas.includes(k) ? g.escolhidas.filter(x => x !== k) : g.escolhidas.concat(k);
    try { localStorage.setItem(op.guardar, JSON.stringify(g.escolhidas)); } catch (e) {}
    g.desenhar();
  };
  raiz.querySelector(".periodos").onclick = ev => { const b = ev.target.closest("button"); if (!b) return; g.periodo = b.dataset.p; g.desloc = 0; g.desenhar(); };
  q("[data-antes]").onclick = () => { g.desloc--; g.desenhar(); };
  q("[data-depois]").onclick = () => { if (g.desloc < 0) g.desloc++; g.desenhar(); };
  let espera;
  window.addEventListener("resize", () => { clearTimeout(espera); espera = setTimeout(() => !raiz.closest(".oculto") && g.dados.length && g.desenhar(), 200); });
  g.limpar = () => g.cache.clear();
  return g;
}
