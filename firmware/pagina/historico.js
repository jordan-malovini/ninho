/* Guia HISTÓRICO do Ninho.
   GET /api/relatorio?dias=7 -> {dias: [{dia, modulos: {host: {serie: [min, max, media, n]}}}]}
   GET /api/eventos?n=150    -> {eventos: [["AAAA-MM-DD HH:MM", modulo, texto], ...]} (o mais novo primeiro)
   Conferência: GET <endereço do Apps Script>?conferir=1 (tools/drive/Codigo.gs), direto do navegador. */
(() => {
  let eventos = [], ultimoRelatorio = null;
  const SERIES = {
    joaodebarro: [["umidade", "Umidade do solo", "%", "faixa"], ["bateria_mv", "Bateria (mínima)", "mV", "min"]],
    bemtevi: [["temperatura", "Temperatura", "°C", "faixa"], ["umidade", "Umidade do ar (média)", "%", "media"], ["chuva", "Chuva", "mm", "soma"], ["rajada", "Rajada máxima", "m/s", "max"]],
    sabia: [["chuva", "Chuva", "mm", "soma"], ["temperatura", "Temperatura", "°C", "faixa"]],
    sabialite: []
  };

  function nomeDoHost(host) {
    const m = ((app.estado && app.estado.todos) || []).find(x => x.host === host);
    if (m) return m.nome;
    const r = /^radio-(\w+)-(\d+)$/.exec(host);
    return r ? ({solo: "Sensor", clima: "Estação", rega: "Sabiá Lite"}[r[1]] || "Módulo") + " " + r[2] + " (rádio)" : host;
  }
  function tipoDoHost(host) {
    const m = ((app.estado && app.estado.todos) || []).find(x => x.host === host);
    if (m) return m.tipo;
    const r = /^radio-(\w+)-/.exec(host);
    return r ? TIPO_DO_RADIO[r[1]] : (Object.keys(TIPOS_MODULO).find(t => host.replace(/[-\d].*$/, "") === t) || "outro");
  }

  // Junta os dias: mínimo dos mínimos, máximo dos máximos, média ponderada; chuva = soma do máximo de cada dia
  function semana(dias, host, serie, como) {
    let min = Infinity, max = -Infinity, soma = 0, n = 0, total = 0, temDado = false;
    for (const d of dias) {
      const v = d.modulos[host] && d.modulos[host][serie];
      if (!v) continue;
      temDado = true;
      min = Math.min(min, v[0]); max = Math.max(max, v[1]); soma += v[2] * v[3]; n += v[3]; total += v[1];
    }
    if (!temDado) return "–";
    if (como === "faixa") return num(min, 1) + " a " + num(max, 1);
    if (como === "min") return num(min);
    if (como === "max") return num(max, 1);
    if (como === "soma") return num(total, 1);
    return num(soma / n, 0);
  }

  function regasDaSemana(host) {
    return eventos.filter(ev => ev[1] === host && /começou a regar/.test(ev[2]));
  }

  async function carregarRelatorio() {
    try {
      ultimoRelatorio = DEMO ? demoRelatorio() : await api("/api/relatorio?dias=7");
      desenharRelatorio();
    } catch (e) { definir("relatorioPeriodo", e.message); }
  }

  function desenharRelatorio() {
    const r = ultimoRelatorio;
    if (!r) return;
    {
      const dias = r.dias || [];
      if (!dias.length) return;
      definir("relatorioPeriodo", "De " + dias[0].dia.split("-").reverse().join("/") + " a " + dias[dias.length - 1].dia.split("-").reverse().join("/"));
      const hosts = [...new Set(dias.flatMap(d => Object.keys(d.modulos)))];
      $("relatorioCorpo").innerHTML = hosts.length ? hosts.map(h => {
        const tipo = tipoDoHost(h), series = SERIES[tipo] || [];
        const regas = regasDaSemana(h);
        const linhas = series.map(([s, rot, un, como]) => `<div><span class="suave">${rot}</span><span>${semana(dias, h, s, como)} ${un}</span></div>`);
        if (tipo === "sabia" || tipo === "sabialite") linhas.push(`<div><span class="suave">Regas</span><span>${regas.length}</span></div>`);
        const diasComDado = dias.filter(d => d.modulos[h]).length;
        linhas.push(`<div><span class="suave">Dias com registro</span><span>${diasComDado} de ${dias.length}</span></div>`);
        return `<div class="relatorio-modulo"><p class="titulo-secao">${texto(nomeDoHost(h))} <small class="suave">${(TIPOS_MODULO[tipo] || {nome: ""}).nome}</small></p><div class="status-lista">${linhas.join("")}</div></div>`;
      }).join("") : `<p class="suave">Ainda não há registro nesta semana.</p>`;
    }
  }

  function desenharEventos() {
    const f = $("eventosFiltro").value;
    const lista = eventos.filter(ev => !f || ev[1] === f);
    $("listaEventos").innerHTML = lista.length ? lista.slice(0, 80).map(ev => {
      const [data, hora] = ev[0].split(" ");
      return `<div class="item"><span>${texto(ev[2])}</span><span class="suave pequeno" style="white-space:nowrap">${data.split("-").reverse().slice(0, 2).join("/")} ${hora}</span></div>`;
    }).join("") : `<p class="suave">Nada ainda. Aqui aparecem as regas, mudanças do solo, módulos que pararam de responder e voltaram.</p>`;
    const hosts = [...new Set(eventos.map(ev => ev[1]))];
    const opcoes = `<option value="">Todos os módulos</option>` + hosts.map(h => `<option value="${texto(h)}"${h === f ? " selected" : ""}>${texto(nomeDoHost(h))}</option>`).join("");
    if ($("eventosFiltro").innerHTML !== opcoes) $("eventosFiltro").innerHTML = opcoes;
  }

  async function carregarEventos() {
    try { eventos = (DEMO ? demoEventos() : await api("/api/eventos?n=150")).eventos || []; } catch (e) { eventos = []; }
    desenharEventos();
  }

  async function conferir() {
    let url = "";
    try { url = DEMO ? "demo" : ((await api("/api/config")).nuvem_url || ""); } catch (e) { return toast("Entre em Ajustes com a senha primeiro."); }
    if (!/^https:\/\//.test(url) && !DEMO) return toast("Coloque o endereço do Apps Script em Ajustes › Nuvem.");
    definir("conferenciaTexto", "Lendo as planilhas no Drive… pode levar até um minuto.");
    try {
      const r = DEMO ? demoConferencia() : await (await fetch(url + (url.includes("?") ? "&" : "?") + "conferir=1")).json();
      if (!r.ok) throw new Error(r.erro || "o script não respondeu");
      const pastas = Object.keys(r.pastas);
      $("conferenciaCorpo").innerHTML = `<table class="tabela"><thead><tr><th>Dia</th>${pastas.map(p => `<th>${texto(p)}</th>`).join("")}<th>No Ninho</th></tr></thead><tbody>` +
        r.dias.slice().reverse().map(d => `<tr><td>${d.split("-").reverse().slice(0, 2).join("/")}</td>${pastas.map(p => {
          const c = r.pastas[p];
          return c === null ? `<td class="suave">–</td>` : `<td class="${c[d] ? "" : "falta"}">${c[d] || "faltou"}</td>`;
        }).join("")}<td>${Object.keys((r.ninho || {})[d] || {}).length}</td></tr>`).join("") + `</tbody></table>`;
      definir("conferenciaTexto", "Linhas que cada pasta recebeu por dia. \"faltou\" = aquele módulo não mandou nada ao Drive nesse dia. \"–\" = pasta que não existe (módulo que você não tem ou que não manda ao Drive).");
    } catch (e) { definir("conferenciaTexto", "Não deu para conferir: " + e.message); }
  }

  registrarGuia("historico", {
    abrir() { carregarEventos().then(carregarRelatorio); },
    estado(e) {
      if (app.pagina === "historico") { desenharRelatorio(); desenharEventos(); }  // nomes dos módulos chegaram
      const r = e.registro;
      if (r) definir("historicoTexto", "O registro de todos os módulos, em planilha. Guardado " + (r.cartao ? "no cartão SD" : "na memória da placa" + (r.uso_pct != null ? " (" + r.uso_pct + "% usada)" : "")) + ", a cada " + r.intervalo_min + " min." + (r.ok === false ? " Atenção: a gravação está falhando." : ""));
    },
    demo: () => ({registro: {ok: true, cartao: true, intervalo_min: 10}})
  });
  $("eventosFiltro").onchange = desenharEventos;
  $("btnConferir").onclick = conferir;
  $("btnImprimirRelatorio").onclick = () => { document.body.classList.add("imprimindo-relatorio"); window.print(); document.body.classList.remove("imprimindo-relatorio"); };

  /* modo demonstração */
  function demoDia(d) { return new Date(Date.now() - d * 86400000).toLocaleDateString("sv"); }
  function demoRelatorio() {
    return {dias: [6, 5, 4, 3, 2, 1, 0].map(d => ({dia: demoDia(d), modulos: {
      joaodebarro: {umidade: [48 + d, 66 - d, 57, 144], bateria_mv: [3880, 4010, 3950, 144]},
      "joaodebarro-2": {umidade: [27 + d, 44, 35, 144], bateria_mv: [3420, 3500, 3460, 144]},
      bemtevi: {temperatura: [18.2 + d / 2, 31.4 - d / 3, 24.6, 144], umidade: [41, 92, 66, 144], chuva: [0, d === 2 ? 12.4 : d === 5 ? 3.2 : 0, 0, 144], rajada: [0, 7.5 + d, 2, 144]},
      sabia: {chuva: [0, d === 2 ? 11.8 : 0, 0, 144], temperatura: [18.6, 31, 24.9, 144], setor: [0, 4, 1, 144]}}}))};
  }
  function demoEventos() {
    const ag = Date.now(), f = ms => { const d = new Date(ag - ms); return d.toLocaleDateString("sv") + " " + d.toTimeString().slice(0, 5); };
    return {eventos: [
      [f(15 * 60e3), "sabia", "Sabiá do café: setor 2 começou a regar (40 min)"],
      [f(55 * 60e3), "sabia", "Sabiá do café: setor 1 parou"],
      [f(95 * 60e3), "sabia", "Sabiá do café: setor 1 começou a regar (40 min)"],
      [f(3 * 3600e3), "joaodebarro-2", "Café alto: solo ficou Crítico (28%)"],
      [f(4 * 3600e3), "joaodebarro-2", "Café alto: bateria fraca"],
      [f(5 * 3600e3), "sabialite", "Sabiá Lite parou de responder"],
      [f(26 * 3600e3), "sabia", "Sabiá do café: setor 3 começou a regar (30 min)"],
      [f(30 * 3600e3), "bemtevi", "Estação voltou a responder"]]};
  }
  function demoConferencia() {
    const dias = [13, 12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1, 0].map(demoDia);
    const cheio = n => Object.fromEntries(dias.map((d, k) => [d, k === 9 && n === 1 ? 0 : 96 * n]));
    return {ok: true, dias, pastas: {"JOAO DE BARRO": cheio(1), "BEM-TE-VI": cheio(2), SABIA: cheio(3), "SABIA-LITE": null},
      ninho: Object.fromEntries(dias.map(d => [d, {joaodebarro: 1, bemtevi: 1, sabia: 1}]))};
  }
})();
