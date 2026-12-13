/* Guia GRÁFICOS do Ninho: o gráfico geral (grafico-geral.js) com as séries de todos os módulos.
   Dados: GET /api/historico?serie=<modulo>.<serie>&desde=&ate= -> {pontos: [[tempo, valor x10], ...]}. */
(() => {
  let g = null;
  const CHAVE_PAINEL = "ninho_painel_drive";

  function seriesDosModulos() {
    const lista = [];
    for (const m of (app.estado && app.estado.todos) || []) {
      if (!m.host) continue;
      for (const [s, rotulo, unidade] of SERIES_POR_TIPO[m.tipo] || []) lista.push({chave: m.host + "." + s, modulo: m.nome, rotulo, unidade});
    }
    return lista;
  }
  function grafico() {
    if (!g) g = criarGraficoGeral($("graficosGeral"), {
      series: seriesDosModulos,
      buscar: async (chave, t0, t1) => ((await api(`/api/historico?serie=${encodeURIComponent(chave)}&desde=${Math.floor(t0)}&ate=${Math.floor(t1)}`)).pontos || []).map(([t, v]) => [t, v / 10]),
      agora: () => (app.estado && app.estado.agora) || Math.floor(Date.now() / 1000),
      guardar: "ninho_graficos"
    });
    return g;
  }
  function mostrarLinkPainel() {
    let url = "";
    try { url = localStorage.getItem(CHAVE_PAINEL) || ""; } catch (e) {}
    $("painelDriveUrl").value = url;
    $("linkPainelDrive").classList.toggle("oculto", !/^https:\/\//.test(url));
    $("linkPainelDrive").href = url || "#";
  }
  $("painelDriveUrl").addEventListener("change", () => {
    try { localStorage.setItem(CHAVE_PAINEL, $("painelDriveUrl").value.trim()); } catch (e) {}
    mostrarLinkPainel();
  });
  mostrarLinkPainel();

  const desde0 = p => meiaNoite(+p.get("desde"));
  let primeiro = true;
  registrarGuia("graficos", {
    abrir: () => app.estado && grafico().desenhar(),
    estado() {
      if (app.pagina !== "graficos") return;
      if (primeiro) { primeiro = false; grafico().desenhar(); } else grafico().desenharEscolha();
    },
    demoHistorico: p => {
      const serie = String(p.get("serie"));
      if (!serie.includes(".")) return null;
      const [host, s] = serie.split(".");
      if (s.startsWith("raio")) {  // poucos pontos: um por raio, ou um por dia
        const pontos = [];
        for (let t = desde0(p); t < Math.min(+p.get("ate"), Date.now() / 1000); t += s === "raios" ? DIA : 900)
          if (s === "raios") pontos.push([t + 43200, (new Date(t * 1000).getDate() % 3 ? 0 : 20 + new Date(t * 1000).getDate()) * 10]);
          else if (((t / 3600) % 24) > 16 && ((t / 3600) % 24) < 19) pontos.push([t, (5 + Math.abs(((t / 900) % 12) - 6) * 5) * 10]);
        return {pontos};
      }
      const base = {umidade: host.startsWith("joao") ? (host.endsWith("2") ? 380 : 580) : 650, temperatura: 245, chuva: 0, bateria_mv: 39000, vento: 25, rajada: 60, pressao: 10120, luz: 300000, setor: 0}[s] || 100;
      const amp = {umidade: 90, temperatura: 60, bateria_mv: 600, vento: 15, rajada: 30, pressao: 40, luz: 300000}[s] || 0;
      const desde = +p.get("desde"), ate = Math.min(+p.get("ate"), Date.now() / 1000), passo = Math.max(1800, Math.floor((ate - desde) / 400)), pontos = [];
      for (let t = desde; t < ate; t += passo) {
        let v = base + amp * Math.sin((t - 30000) / 13751);
        if (s === "chuva") v = (new Date(t * 1000).getDate() % 4 === 0) ? Math.min(124, ((t / 3600) % 24) * 8) : 0;
        if (s === "setor") v = ((t / 3600) % 24) > 5 && ((t / 3600) % 24) < 7 ? 10 * (1 + Math.floor(((t / 60) % 60) / 20)) : 0;
        if (s === "luz") v = Math.max(0, v);
        pontos.push([t, Math.round(v)]);
      }
      return {pontos};
    }
  });
})();
