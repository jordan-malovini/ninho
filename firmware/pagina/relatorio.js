/* =====================================================================
   NINHO: relatório do período (Histórico › Relatório), no modelo aprovado em 13/12/2026:
   resumo com destaques, clima, solo, irrigação, ocorrências, módulos e anotações, em A4.

   De onde vem cada coisa:
   - GET /api/relatorio?desde=AAAA-MM-DD&ate=AAAA-MM-DD (até 62 dias)
       {dias: [{dia, modulos: {host: {serie: [min, max, media, n]}}}]}: clima, chuva (o maior total do dia),
       solo e bateria de cada dia, do registro do Ninho.
   - GET /api/eventos?desde=&ate=: linha do tempo do Ninho. As regas saem dos eventos "setor N começou a
     regar" e "setor N parou", que o Ninho anota na hora; as ocorrências, dos outros eventos.
   - GET /api/historico?serie=raios|raio_min: raios de cada dia (o Ninho pede ao Bem-te-vi).
   - Nomes e tipos dos setores: o /api/config de cada Sabiá (pela senha guardada), se der.
   O relatório é montado como uma página à parte (prévia num iframe), que imprime sozinha em A4.
   ===================================================================== */
const relatorio = (() => {
  const LIMITES_PADRAO = {encharcado: 85, atencao: 45, critico: 30};
  const CORES = {tmax: "#B7791F", tmin: "#2B6CA3", chuva: "#2B6CA3", vento: "#2C7A7B", rajada: "#9C4221", umidade: "#2F855A", raio: "#C05621", rega: "#2F6B4F"};
  const SOLO_CORES = ["#1B2A22", "#8A5A2B", "#6B46C1", "#2C7A7B", "#9C4221"];
  const DIA_MS = 86400000;
  let periodo = {tipo: "7d"};

  const dataIso = d => d.toLocaleDateString("sv");  // AAAA-MM-DD na hora local
  const ddmm = iso => iso.slice(8, 10) + "/" + iso.slice(5, 7);
  const ddmmaaaa = iso => ddmm(iso) + "/" + iso.slice(0, 4);
  const diaCurto = iso => new Date(iso + "T12:00").toLocaleDateString("pt-BR", {weekday: "short"}).replace(".", "");
  const esc = texto;
  const n1 = v => num(v, v % 1 ? 1 : 0);

  function intervalo() {
    const hoje = new Date(); hoje.setHours(12, 0, 0, 0);
    if (periodo.tipo === "30d") return [dataIso(new Date(hoje - 29 * DIA_MS)), dataIso(hoje)];
    if (periodo.tipo === "mes") {
      const ini = new Date(hoje.getFullYear(), hoje.getMonth() - 1, 1, 12), fim = new Date(hoje.getFullYear(), hoje.getMonth(), 0, 12);
      return [dataIso(ini), dataIso(fim)];
    }
    if (periodo.tipo === "datas" && periodo.desde && periodo.ate) return [periodo.desde, periodo.ate];
    return [dataIso(new Date(hoje - 6 * DIA_MS)), dataIso(hoje)];
  }

  /* ------------------------------ dados ------------------------------ */
  async function buscar(desde, ate) {
    const t0 = new Date(desde + "T00:00").getTime() / 1000, t1 = new Date(ate + "T23:59:59").getTime() / 1000;
    const [rel, ev, raios, raioMin] = await Promise.all([
      DEMO ? demoRelatorio(desde, ate) : api(`/api/relatorio?desde=${desde}&ate=${ate}`),
      (DEMO ? Promise.resolve(demoEventos(desde, ate)) : api(`/api/eventos?desde=${desde}&ate=${ate}`)).catch(() => ({eventos: []})),
      api(`/api/historico?serie=raios&desde=${Math.floor(t0)}&ate=${Math.floor(t1)}`).catch(() => ({pontos: []})),
      api(`/api/historico?serie=raio_min&desde=${Math.floor(t0)}&ate=${Math.floor(t1)}`).catch(() => ({pontos: []}))
    ]);
    const porDia = pontos => { const m = {}; for (const [t, v] of pontos || []) m[dataIso(new Date(t * 1000))] = v / 10; return m; };
    return {dias: rel.dias || [], eventos: (ev.eventos || []).slice().reverse(), raios: porDia(raios.pontos), raioMin: porDia(raioMin.pontos)};
  }

  const todos = () => (app.estado && app.estado.todos) || [];
  function tipoDoHost(host) {
    const m = todos().find(x => x.host === host);
    if (m) return m.tipo;
    const r = /^radio-(\w+)-/.exec(host);
    return r ? TIPO_DO_RADIO[r[1]] : (Object.keys(TIPOS_MODULO).find(t => host.replace(/[-\d].*$/, "") === t) || "outro");
  }
  function nomeDoHost(host) {
    const m = todos().find(x => x.host === host);
    if (m) return m.nome;
    const r = /^radio-(\w+)-(\d+)$/.exec(host);
    return r ? ({solo: "Sensor", clima: "Estação", rega: "Sabiá Lite"}[r[1]] || "Módulo") + " " + r[2] + " (rádio)" : host;
  }
  const valor = (d, host, serie, k) => { const v = d.modulos[host] && d.modulos[host][serie]; return v ? Number(v[k]) : null; };

  // Regas a partir dos eventos do Ninho: começo e fim de cada setor, por controlador.
  function regas(eventos) {
    const porHost = {};
    const abertas = {};
    for (const [quando, host, txt] of eventos) {
      const t = new Date(quando.replace(" ", "T")).getTime();
      let m = /setor (\d+) começou a regar \((\d+) min\)/.exec(txt);
      const h = porHost[host] = porHost[host] || {setores: {}, porDia: {}};
      if (m) { abertas[host + "|" + m[1]] = {t, plano: Number(m[2])}; continue; }
      m = /setor (\d+) parou/.exec(txt);
      if (!m) continue;
      const a = abertas[host + "|" + m[1]];
      if (!a) continue;
      delete abertas[host + "|" + m[1]];
      const minutos = Math.max(1, Math.round((t - a.t) / 60000));
      const s = h.setores[m[1]] = h.setores[m[1]] || {regas: 0, minutos: 0};
      s.regas++; s.minutos += minutos;
      const dia = dataIso(new Date(a.t));
      h.porDia[dia] = (h.porDia[dia] || 0) + minutos;
    }
    for (const k of Object.keys(porHost)) if (!Object.keys(porHost[k].setores).length) delete porHost[k];
    return porHost;
  }

  /* ----------------------------- desenho ----------------------------- */
  function grafico(dias, series, op = {}) {
    const w = op.w || 680, h = op.h || 170, E = 40, D = 8, T = 12, B = 22, L = w - E - D, A = h - T - B, n = dias.length;
    const vals = series.flatMap(s => s.v.filter(v => v != null));
    // Escala "redonda" (a mesma dos gráficos da página, escalaAuto em grafico.js), quando não vem pronta
    let lo = op.min, hi = op.max, marcas;
    if (lo == null || hi == null) {
      const a = vals.length ? Math.min(...vals) : 0, b = vals.length ? Math.max(...vals) : 1;
      const e = escalaAuto(lo != null ? lo : a - (op.folga || 1), hi != null ? hi : b + (op.folga || 1), op.min === 0);
      lo = e.min; hi = e.max; marcas = e.marcas;
    } else marcas = [0, 1, 2, 3, 4].map(k => lo + k * (hi - lo) / 4);
    const X = i => E + (i + 0.5) * L / n, Y = v => T + (hi - Math.max(lo, Math.min(hi, v))) / (hi - lo) * A;
    let s = `<svg viewBox="0 0 ${w} ${h}" class="g">`;
    for (const f of op.faixas || []) s += `<rect x="${E}" y="${Y(f[1])}" width="${L}" height="${Y(f[0]) - Y(f[1])}" fill="${f[2]}" opacity=".12"/>`;
    for (const v of marcas)
      s += `<line x1="${E}" x2="${w - D}" y1="${Y(v)}" y2="${Y(v)}" stroke="#E6E2D6"/><text x="${E - 5}" y="${Y(v) + 4}" text-anchor="end">${rotuloEixo(v)}</text>`;
    const pulo = n <= 10 ? 1 : n <= 16 ? 2 : n <= 31 ? 3 : 7;
    dias.forEach((d, i) => { if (i % pulo === 0) s += `<text x="${X(i)}" y="${h - 6}" text-anchor="middle">${n <= 7 ? diaCurto(d) : ddmm(d)}</text>`; });
    for (const m of op.marcas || []) s += `<line x1="${E}" x2="${w - D}" y1="${Y(m[0])}" y2="${Y(m[0])}" stroke="${m[1]}" stroke-width="1.4"/><text x="${w - D - 4}" y="${Y(m[0]) - 4}" text-anchor="end" fill="${m[1]}" font-weight="600">${m[2]}</text>`;
    series.forEach((se, j) => {
      if (op.barras) {
        const bw = L / n * 0.62 / series.length;
        se.v.forEach((v, i) => {
          if (v == null) return;
          const x = X(i) - L / n * 0.31 + j * bw;
          s += `<rect x="${x.toFixed(1)}" y="${Y(v).toFixed(1)}" width="${Math.max(1, bw - 1.5).toFixed(1)}" height="${(Y(lo) - Y(v)).toFixed(1)}" rx="2" fill="${se.cor}"/>`;
          if (v && series.length === 1 && n <= 14) s += `<text x="${(x + bw / 2).toFixed(1)}" y="${(Y(v) - 4).toFixed(1)}" text-anchor="middle" fill="#1B2A22">${n1(v)}</text>`;
        });
      } else {
        let caminho = "", antes = false;
        se.v.forEach((v, i) => { if (v == null) { antes = false; return; } caminho += (antes ? "L" : "M") + X(i).toFixed(1) + " " + Y(v).toFixed(1); antes = true; });
        s += `<path d="${caminho}" fill="none" stroke="${se.cor}" stroke-width="2.2" stroke-linejoin="round"/>`;
        if (n <= 31) se.v.forEach((v, i) => { if (v != null) s += `<circle cx="${X(i).toFixed(1)}" cy="${Y(v).toFixed(1)}" r="${n <= 14 ? 3 : 2}" fill="#fff" stroke="${se.cor}" stroke-width="2"/>`; });
      }
    });
    s += "</svg>";
    if (series.length > 1 || op.legenda) s += `<div class="leg">${series.map(se => `<span><i style="background:${se.cor}"></i>${esc(se.nome)}</span>`).join("")}</div>`;
    return s;
  }
  const cartaoNum = (titulo, v, un, sub) => `<div class="num"><p>${titulo}</p><b>${v}<small> ${un}</small></b>${sub ? `<p class="s">${sub}</p>` : ""}</div>`;
  const semDado = texto => `<p class="vazio">${texto}</p>`;

  function montar(desde, ate, dados) {
    const dias = [];
    for (let t = new Date(desde + "T12:00"); dataIso(t) <= ate; t = new Date(t.getTime() + DIA_MS)) dias.push(dataIso(t));
    const doDia = Object.fromEntries(dados.dias.map(d => [d.dia, d]));
    const hosts = [...new Set(dados.dias.flatMap(d => Object.keys(d.modulos)))];
    const estacao = hosts.find(h => tipoDoHost(h) === "bemtevi") || hosts.find(h => tipoDoHost(h) === "sabia");
    const solos = hosts.filter(h => tipoDoHost(h) === "joaodebarro");
    const serie = (host, s, k) => dias.map(d => doDia[d] ? valor(doDia[d], host, s, k) : null);
    const L = (app.estado && app.estado.solo_limites) || LIMITES_PADRAO;
    const faixa = u => u >= L.encharcado ? "encharcado" : u >= L.atencao ? "ideal" : u >= L.critico ? "atencao" : "critico";
    const NOME_FAIXA = {encharcado: "encharcado", ideal: "ideal", atencao: "atenção", critico: "crítico"};
    const CLASSE = {encharcado: "ag", ideal: "ok", atencao: "at", critico: "cr"};

    // Clima
    const tmax = estacao ? serie(estacao, "temperatura", 1) : [], tmin = estacao ? serie(estacao, "temperatura", 0) : [];
    const chuva = estacao ? serie(estacao, "chuva", 1) : [];
    const vento = estacao ? serie(estacao, "vento", 2) : [], rajada = estacao ? serie(estacao, "rajada", 1) : [];
    const umidAr = estacao ? serie(estacao, "umidade", 2) : [];
    const raios = dias.map(d => dados.raios[d] != null ? dados.raios[d] : null);
    const temRaios = raios.some(v => v != null);
    const somar = a => a.reduce((x, v) => x + (v || 0), 0);
    const chuvaTotal = somar(chuva), diasChuva = chuva.filter(v => v >= 1).length;
    const tVals = tmax.concat(tmin).filter(v => v != null), tMed = estacao ? serie(estacao, "temperatura", 2).filter(v => v != null) : [];
    const raiosTotal = somar(raios), raioPerto = Math.min(...Object.values(dados.raioMin), Infinity);

    // Rega
    const rg = regas(dados.eventos);
    const minutosRega = Object.values(rg).reduce((x, h) => x + Object.values(h.setores).reduce((y, s) => y + s.minutos, 0), 0);
    const nRegas = Object.values(rg).reduce((x, h) => x + Object.values(h.setores).reduce((y, s) => y + s.regas, 0), 0);
    const pulados = dados.eventos.filter(e => /pul|adiad/i.test(e[2])).length;

    // Destaques (frases montadas dos dados)
    const destaques = [];
    if (estacao) {
      if (chuvaTotal >= 1) {
        const i = chuva.indexOf(Math.max(...chuva.filter(v => v != null)));
        destaques.push(`<b>Choveu ${n1(chuvaTotal)} mm</b> em ${diasChuva} ${diasChuva === 1 ? "dia" : "dias"}; o dia mais chuvoso foi ${diaCurto(dias[i])} ${ddmm(dias[i])} (${n1(chuva[i])} mm).`);
      } else destaques.push(`<b>Não choveu</b> no período.`);
    }
    for (const h of solos) {
      const contagem = {};
      serie(h, "umidade", 2).forEach(v => { if (v != null) contagem[faixa(v)] = (contagem[faixa(v)] || 0) + 1; });
      const ruins = ["critico", "atencao", "encharcado"].filter(f => contagem[f]);
      destaques.push(`<b>${esc(nomeDoHost(h))}</b>: ` + (ruins.length ? ruins.map(f => `<span class="${CLASSE[f]}">${NOME_FAIXA[f]}</span> em ${contagem[f]} ${contagem[f] === 1 ? "dia" : "dias"}`).join(", ") + (contagem.ideal ? `, ideal nos outros ${contagem.ideal}` : "") + "." : `faixa <span class="ok">ideal</span> o período todo.`));
    }
    if (temRaios && raiosTotal) destaques.push(`<b>${num(raiosTotal)} raios</b> detectados${isFinite(raioPerto) ? `, o mais perto ${raioPerto <= 1 ? "em cima" : "a " + num(raioPerto) + " km"}` : ""}.`);
    const energia = dados.eventos.filter(e => /faltou energia/.test(e[2])).length;
    if (energia) destaques.push(`<b>${energia} ${energia === 1 ? "falta" : "faltas"} de energia</b> durante a rega.`);
    const caidas = dados.eventos.filter(e => /parou de responder/.test(e[2]));
    if (caidas.length) destaques.push(`Módulos que pararam de responder: ${[...new Set(caidas.map(e => esc(nomeDoHost(e[1]))))].join(", ")} (${caidas.length} ${caidas.length === 1 ? "vez" : "vezes"}).`);
    if (minutosRega) destaques.push(`<b>${num(minutosRega / 60, 1)} h de rega</b> em ${nRegas} ${nRegas === 1 ? "rega" : "regas"}.`);

    const nDias = dias.length;
    let p1 = `<div class="topo"><div><span class="marca">NINHO</span><h1>Relatório ${nDias === 7 ? "da semana" : nDias >= 28 && nDias <= 31 ? "do mês" : "do período"}</h1><p>${esc((app.estado && app.estado.nome) || "Ninho")}</p></div>
      <div style="text-align:right"><p><b>${ddmmaaaa(desde)} a ${ddmmaaaa(ate)}</b> · ${nDias} ${nDias === 1 ? "dia" : "dias"}</p><p>gerado em ${new Date().toLocaleString("pt-BR", {dateStyle: "short", timeStyle: "short"})}</p></div></div>
      <h2>Resumo</h2><div class="nums">
      ${cartaoNum("Chuva no período", estacao ? n1(chuvaTotal) : "–", "mm", estacao ? `${diasChuva} ${diasChuva === 1 ? "dia" : "dias"} com chuva` : "sem estação")}
      ${cartaoNum("Rega", minutosRega ? num(minutosRega / 60, 1) : "–", "h", minutosRega ? `${nRegas} regas${pulados ? ` · ${pulados} adiadas` : ""}` : "sem regas registradas")}
      ${cartaoNum("Temperatura", tVals.length ? `${num(Math.min(...tVals))}–${num(Math.max(...tVals))}` : "–", "°C", tMed.length ? `média ${num(tMed.reduce((a, b) => a + b, 0) / tMed.length)} °C` : "")}
      ${cartaoNum("Raios", temRaios ? num(raiosTotal) : "–", "", temRaios && isFinite(raioPerto) ? `o mais perto ${raioPerto <= 1 ? "em cima" : "a " + num(raioPerto) + " km"}` : temRaios ? "" : "sem detector")}
      </div>${destaques.length ? `<ul class="destaques">${destaques.map(d => `<li>${d}</li>`).join("")}</ul>` : ""}
      <h2>Clima${estacao ? ` <small>${esc(nomeDoHost(estacao))}</small>` : ""}</h2>`;
    if (!estacao) p1 += semDado("Nenhuma estação registrada no período.");
    else {
      p1 += `<h3>Temperatura máxima e mínima (°C)</h3>${grafico(dias, [{v: tmax, cor: CORES.tmax, nome: "Máxima"}, {v: tmin, cor: CORES.tmin, nome: "Mínima"}])}
        <div class="duas"><div><h3>Chuva por dia (mm)</h3>${grafico(dias, [{v: chuva, cor: CORES.chuva}], {w: 330, h: 150, barras: true, min: 0})}</div>
        <div><h3>Vento médio e rajada máxima (m/s)</h3>${grafico(dias, [{v: vento, cor: CORES.vento, nome: "Vento médio"}, {v: rajada, cor: CORES.rajada, nome: "Rajada"}], {w: 330, h: 150, min: 0})}</div></div>
        <div class="duas"><div><h3>Umidade do ar média (%)</h3>${grafico(dias, [{v: umidAr, cor: CORES.umidade}], {w: 330, h: 140})}</div>
        <div><h3>Raios por dia</h3>${temRaios ? grafico(dias, [{v: raios, cor: CORES.raio}], {w: 330, h: 140, barras: true, min: 0}) : semDado("Sem detector de raios.")}</div></div>`;
    }

    // Solo
    let p2 = `<h2 style="margin-top:0">Solo <small>João-de-Barro</small></h2>`;
    if (!solos.length) p2 += semDado("Nenhum sensor de solo registrado no período.");
    else {
      p2 += `<p class="nota">Umidade média de cada dia, com as faixas de umidade.</p>` + grafico(dias, solos.map((h, i) => ({v: serie(h, "umidade", 2), cor: SOLO_CORES[i % 5], nome: nomeDoHost(h)})), {min: 0, max: 100, legenda: true,
        faixas: [[L.encharcado, 100, "#2B6CA3"], [L.atencao, L.encharcado, "#2F6B4F"], [L.critico, L.atencao, "#B7791F"], [0, L.critico, "#B42318"]],
        marcas: [[L.encharcado, "#2B6CA3", "Encharcado"], [L.atencao, "#B7791F", "Atenção"], [L.critico, "#B42318", "Crítico"]]});
      p2 += `<table><tr><th>Sensor</th><th class="n">Média</th><th class="n">Mín.</th><th class="n">Máx.</th><th>Dias em cada faixa</th><th class="n">Bateria (mín.)</th></tr>` + solos.map(h => {
        const med = serie(h, "umidade", 2).filter(v => v != null), mn = serie(h, "umidade", 0).filter(v => v != null), mx = serie(h, "umidade", 1).filter(v => v != null);
        const bat = serie(h, "bateria_mv", 0).filter(v => v != null);
        const c = {}; med.forEach(v => { c[faixa(v)] = (c[faixa(v)] || 0) + 1; });
        const vmin = bat.length ? Math.min(...bat) : null;
        return `<tr><td><b>${esc(nomeDoHost(h))}</b></td><td class="n">${med.length ? num(med.reduce((a, b) => a + b, 0) / med.length) + " %" : "–"}</td><td class="n">${mn.length ? num(Math.min(...mn)) + " %" : "–"}</td><td class="n">${mx.length ? num(Math.max(...mx)) + " %" : "–"}</td>
          <td>${["ideal", "atencao", "critico", "encharcado"].filter(f => c[f]).map(f => `<span class="${CLASSE[f]}">${NOME_FAIXA[f]} ${c[f]}</span>`).join(" · ") || "–"}</td>
          <td class="n${vmin != null && vmin < 3500 ? " at" : ""}">${vmin != null ? num(vmin / 1000, 2) + " V" : "–"}</td></tr>`;
      }).join("") + `</table>`;
    }

    // Irrigação
    p2 += `<h2>Irrigação</h2>`;
    const controladores = Object.keys(rg);
    if (!controladores.length) p2 += semDado("Nenhuma rega registrada pelo Ninho no período.");
    for (const host of controladores) {
      const h = rg[host], cfg = setoresDoSabia[(todos().find(m => m.host === host) || {}).i] || [];
      const nomeSetor = k => (cfg[k - 1] && cfg[k - 1].nome) || "Setor " + k;
      const tipoSetor = k => ({aspersao: "Aspersão", gotejo: "Gotejo"})[cfg[k - 1] && cfg[k - 1].tipo] || "";
      const setores = Object.keys(h.setores).map(Number).sort((a, b) => a - b);
      const totR = setores.reduce((x, k) => x + h.setores[k].regas, 0), totM = setores.reduce((x, k) => x + h.setores[k].minutos, 0);
      p2 += `<h3>Minutos de rega por dia: ${esc(nomeDoHost(host))}</h3>${grafico(dias, [{v: dias.map(d => h.porDia[d] || 0), cor: CORES.rega}], {h: 150, barras: true, min: 0})}
        <table><tr><th>Setor</th><th>Tipo</th><th class="n">Regas</th><th class="n">Minutos</th><th class="n">Média por rega</th></tr>
        ${setores.map(k => `<tr><td><b>${esc(nomeSetor(k))}</b></td><td>${tipoSetor(k)}</td><td class="n">${h.setores[k].regas}</td><td class="n">${h.setores[k].minutos}</td><td class="n">${Math.round(h.setores[k].minutos / h.setores[k].regas)} min</td></tr>`).join("")}
        <tr><th>Total</th><th></th><th class="n">${totR}</th><th class="n">${totM}</th><th class="n">${num(totM / 60, 1)} h</th></tr></table>`;
    }
    const primeiroEvento = dados.eventos.length ? dados.eventos[0][0].slice(0, 10) : null;
    if (primeiroEvento && primeiroEvento > desde) p2 += `<p class="nota">A linha do tempo do Ninho guarda as últimas semanas: as regas e ocorrências aparecem a partir de ${ddmm(primeiroEvento)}.</p>`;

    // Ocorrências e módulos
    const ocorrencias = dados.eventos.filter(e => !/começou a regar|setor \d+ parou/.test(e[2]));
    let p3 = `<h2 style="margin-top:0">Ocorrências</h2>` + (ocorrencias.length ? `<table><tr><th>Quando</th><th>Módulo</th><th>O que aconteceu</th></tr>` +
      ocorrencias.slice(-30).map(e => `<tr><td>${diaCurto(e[0].slice(0, 10))} ${ddmm(e[0].slice(0, 10))} ${e[0].slice(11, 16)}</td><td>${esc(nomeDoHost(e[1]))}</td><td class="${/fraca|parou|Crítico|faltou/.test(e[2]) ? "at" : ""}">${esc(e[2].replace(/^[^:]+: /, ""))}</td></tr>`).join("") +
      `</table>${ocorrencias.length > 30 ? `<p class="nota">Mostrando as 30 mais recentes de ${ocorrencias.length}.</p>` : ""}` : semDado("Nenhuma ocorrência no período."));
    const ms = todos();
    p3 += `<h2>Módulos</h2>` + (ms.length ? `<table><tr><th>Módulo</th><th>Tipo</th><th class="n">Dias com registro</th><th>Última notícia</th><th>Firmware</th></tr>` + ms.map(m => {
      const comDado = dados.dias.filter(d => d.modulos[m.host]).length;
      return `<tr><td><b>${esc(m.nome)}</b></td><td>${(TIPOS_MODULO[m.tipo] || {nome: m.tipo}).nome}</td><td class="n${comDado < dados.dias.length ? " at" : ""}">${comDado} de ${dados.dias.length}</td>
        <td>${m.no_ar ? "no ar" : m.visto ? ha(Math.floor(Date.now() / 1000) - m.visto) : "–"}</td><td>${esc((m.e && m.e.versao) || "–")}</td></tr>`;
    }).join("") + `</table>` : semDado("Nenhum módulo."));
    p3 += `<h2>Anotações</h2>` + `<div class="anot"></div>`.repeat(6);

    const paginas = [p1, p2, p3];
    return `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8"><title>Relatório ${ddmm(desde)} a ${ddmm(ate)} · Ninho</title><style>${CSS}</style></head><body>` +
      paginas.map((p, i) => `<section class="folha">${p}<div class="rod"><span>Ninho · relatório de ${ddmmaaaa(desde)} a ${ddmmaaaa(ate)}</span><span>página ${i + 1} de ${paginas.length}</span></div></section>`).join("") + `</body></html>`;
  }

  const CSS = `@page{size:A4;margin:14mm 13mm}*{box-sizing:border-box}
body{font-family:Inter,system-ui,-apple-system,"Segoe UI",sans-serif;color:#1B2A22;margin:0;background:#E9E6DD;font-size:11.5px;line-height:1.4}
.folha{background:#fff;width:210mm;min-height:297mm;margin:16px auto;padding:14mm 13mm;box-shadow:0 2px 12px rgba(0,0,0,.12);display:flex;flex-direction:column}
@media print{body{background:#fff}.folha{margin:0;box-shadow:none;width:auto;min-height:0;padding:0;break-after:page}.folha:last-child{break-after:auto}}
h1{font-size:22px;margin:0}h2{font-size:14px;margin:18px 0 8px;padding-bottom:4px;border-bottom:2px solid #2F6B4F;color:#2F6B4F}h2 small{font-weight:400;color:#55635B;font-size:11px;margin-left:6px}
h3{font-size:12px;margin:10px 0 4px}.topo{display:flex;justify-content:space-between;align-items:flex-end;border-bottom:1px solid #DDD8C9;padding-bottom:10px}
.topo p{margin:2px 0 0;color:#55635B}.marca{font-weight:800;letter-spacing:.04em;color:#2F6B4F;font-size:13px}
.nums{display:grid;grid-template-columns:repeat(4,1fr);gap:8px;margin-top:10px}.num{border:1px solid #E6E2D6;border-radius:8px;padding:8px 10px}
.num p{margin:0;color:#55635B;font-size:10.5px}.num b{font-size:20px;display:block;margin-top:2px}.num small{font-size:11px;font-weight:400;color:#55635B}.num .s{font-size:10px;margin-top:2px}
.destaques{margin:10px 0 0;padding-left:18px}.destaques li{margin:2px 0}.g{width:100%;height:auto;display:block}.g text{font-size:10px;fill:#55635B}
.leg{display:flex;gap:12px;font-size:10px;color:#55635B;margin-top:2px}.leg i{display:inline-block;width:9px;height:9px;border-radius:2px;margin-right:4px;vertical-align:-1px}
.duas{display:grid;grid-template-columns:1fr 1fr;gap:14px}table{width:100%;border-collapse:collapse;font-size:11px;margin-top:6px}th,td{text-align:left;padding:4px 6px;border-bottom:1px solid #EFECE3}
th{color:#55635B;font-weight:600;font-size:10.5px}td.n,th.n{text-align:right}.ok{color:#2F6B4F;font-weight:600}.at{color:#B7791F;font-weight:600}.cr{color:#B42318;font-weight:600}.ag{color:#2B6CA3;font-weight:600}
.vazio,.nota{color:#55635B;margin:4px 0}.anot{border-bottom:1px solid #C9C4B5;height:24px}.rod{margin-top:auto;padding-top:14px;color:#8A948E;font-size:9.5px;display:flex;justify-content:space-between}`;

  /* ----------------------------- página ----------------------------- */
  let html = "";
  async function gerar() {
    const [desde, ate] = intervalo();
    if (desde > ate) return toast("A data de início vem depois da de fim.");
    if ((new Date(ate) - new Date(desde)) / DIA_MS > 61) return toast("O período pode ter no máximo 62 dias.");
    definir("relatorioPeriodo", "Montando o relatório de " + ddmmaaaa(desde) + " a " + ddmmaaaa(ate) + "…");
    try {
      // Nomes e tipos dos setores dos Sabiás (com a senha guardada), se ainda não foram lidos
      await Promise.all(todos().filter(m => (m.tipo === "sabia" || m.tipo === "sabialite") && m.senha && !setoresDoSabia[m.i]).map(async m => {
        try { const c = await pedirModulo(m.i, "GET", "/api/config"); if (c && c.setores) setoresDoSabia[m.i] = c.setores.map(s => ({nome: s.nome, ativo: s.ativo, duracaoMin: s.duracaoMin, tipo: s.tipo})); } catch (e) {}
      }));
      html = montar(desde, ate, await buscar(desde, ate));
      const f = $("relatorioPrevia");
      f.srcdoc = html;
      f.onload = () => { try { f.style.height = f.contentDocument.documentElement.scrollHeight + "px"; } catch (e) {} };
      definir("relatorioPeriodo", ddmmaaaa(desde) + " a " + ddmmaaaa(ate));
    } catch (e) { definir("relatorioPeriodo", "Não deu para montar o relatório: " + e.message); }
  }

  function escolher(tipo) {
    periodo.tipo = tipo;
    $$("#relatorioPeriodos button").forEach(b => b.classList.toggle("ativo", b.dataset.p === tipo));
    $("relatorioDatas").classList.toggle("oculto", tipo !== "datas");
    if (tipo !== "datas") gerar();
  }
  $("relatorioPeriodos").onclick = ev => { const b = ev.target.closest("button[data-p]"); if (b) escolher(b.dataset.p); };
  $("btnRelatorioDatas").onclick = () => {
    periodo.desde = $("relatorioDesde").value; periodo.ate = $("relatorioAte").value;
    if (!periodo.desde || !periodo.ate) return toast("Escolha as duas datas.");
    gerar();
  };
  $("btnImprimirRelatorio").onclick = () => { const f = $("relatorioPrevia"); if (html && f.contentWindow) f.contentWindow.print(); };
  $("btnAbrirRelatorio").onclick = () => {
    if (!html) return;
    const url = URL.createObjectURL(new Blob([html], {type: "text/html"}));
    window.open(url, "_blank");
  };
  {
    const hoje = dataIso(new Date());
    $("relatorioAte").value = hoje; $("relatorioAte").max = hoje; $("relatorioDesde").max = hoje;
    $("relatorioDesde").value = dataIso(new Date(Date.now() - 13 * DIA_MS));
  }

  /* -------------------------- demonstração -------------------------- */
  function demoRelatorio(desde, ate) {
    const dias = [];
    for (let t = new Date(desde + "T12:00"), k = 0; dataIso(t) <= ate; t = new Date(t.getTime() + DIA_MS), k++) {
      const s = Math.sin(k * 1.7) * 0.5 + 0.5, chove = (k * 7 + 3) % 5 === 0;
      dias.push({dia: dataIso(t), modulos: {
        joaodebarro: {umidade: [50 + 10 * s, 75 + 8 * s, 62 + 9 * s + (chove ? 10 : 0), 144], bateria_mv: [3880, 4010, 3950, 144]},
        "joaodebarro-2": {umidade: [26 + 10 * s, 52 + 14 * s, 38 + 12 * s + (chove ? 18 : 0), 144], bateria_mv: [3420 - k * 3, 3500, 3460, 144]},
        bemtevi: {temperatura: [18 + 3 * s, 27 + 5 * s, 23 + 3 * s, 144], umidade: [41, 92, 60 + 25 * (chove ? 1 : s * 0.5), 144], chuva: [0, chove ? 4 + 15 * s : 0, 0, 144],
          vento: [0, 4, 2 + 3 * s, 144], rajada: [0, 6 + 8 * s, 3, 144], pressao: [1008, 1016, 1012, 144]},
        sabia: {setor: [0, 8, 1, 144]}}});
    }
    return {dias};
  }
  function demoEventos(desde, ate) {
    const ev = [];
    for (let t = new Date(desde + "T12:00"), k = 0; dataIso(t) <= ate; t = new Date(t.getTime() + DIA_MS), k++) {
      const d = dataIso(t);
      if ((k * 7 + 3) % 5 === 0) { ev.push([d + " 06:00", "sabia", "Sabiá do café: rega automática adiada pela chuva"]); continue; }
      let min = 5 * 60;
      for (let s = 1; s <= 8; s++) {
        const dur = s % 2 ? 35 : 40, hh = m => String(Math.floor(m / 60)).padStart(2, "0") + ":" + String(m % 60).padStart(2, "0");
        if (d === dataIso(new Date()) && min > new Date().getHours() * 60) break;
        ev.push([d + " " + hh(min), "sabia", `Sabiá do café: setor ${s} começou a regar (${dur} min)`]);
        min += dur; ev.push([d + " " + hh(min), "sabia", `Sabiá do café: setor ${s} parou`]); min += 1;
      }
      if (k % 6 === 4) ev.push([d + " 15:42", "sabia", "Sabiá do café: faltou energia, esperando para retomar a rega"]);
      if (k % 9 === 2) ev.push([d + " 22:10", "joaodebarro-2", "Café alto: bateria fraca"]);
      if (k % 4 === 1) ev.push([d + " 13:05", "joaodebarro-2", "Café alto: solo ficou Atenção (41%)"]);
    }
    return {eventos: ev.reverse()};
  }

  return {gerar, escolher};
})();
