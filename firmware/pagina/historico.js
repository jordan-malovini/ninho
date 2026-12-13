/* Guia HISTÓRICO do Ninho.
   O relatório do período fica em relatorio.js.
   GET /api/eventos?n=150    -> {eventos: [["AAAA-MM-DD HH:MM", modulo, texto], ...]} (o mais novo primeiro)
   Conferência: GET <endereço do Apps Script>?conferir=1 (tools/drive/Codigo.gs), direto do navegador. */
(() => {
  let eventos = [], relatorioFeito = false;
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
    abrir() { carregarEventos(); if (!relatorioFeito && app.estado) { relatorioFeito = true; relatorio.gerar(); } },
    estado(e) {
      if (app.pagina === "historico") { desenharEventos(); if (!relatorioFeito) { relatorioFeito = true; relatorio.gerar(); } }  // nomes dos módulos chegaram
      const r = e.registro;
      if (r) definir("historicoTexto", "O registro de todos os módulos, em planilha. Guardado " + (r.cartao ? "no cartão SD" : "na memória da placa" + (r.uso_pct != null ? " (" + r.uso_pct + "% usada)" : "")) + ", a cada " + r.intervalo_min + " min." + (r.ok === false ? " Atenção: a gravação está falhando." : ""));
    },
    demo: () => ({registro: {ok: true, cartao: true, intervalo_min: 10}})
  });
  $("eventosFiltro").onchange = desenharEventos;
  $("btnConferir").onclick = conferir;

  /* modo demonstração */
  function demoDia(d) { return new Date(Date.now() - d * 86400000).toLocaleDateString("sv"); }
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
