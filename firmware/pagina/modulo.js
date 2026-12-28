/* =====================================================================
   NINHO: junta todos os módulos num lugar só.
   O /api/estado do Ninho traz:
     "rede":    [{i, tipo, host, nome, sensor, mesmo_que, ip, visto, visto_ha, no_ar, estado}]  a lista de módulos,
                com o /api/estado de cada um do Wi-Fi do jeito que ele mandou (Sabiá, Sabiá Lite, Bem-te-vi, João-de-Barro);
                mesmo_que = lugar do mesmo módulo no Wi-Fi (quem está nos dois aparece uma vez só);
     "modulos": [{id, w, tipo, nome, visto, no_ar}]  módulos ouvidos pelo rádio, já resumidos em solo/clima/rega.
   Antes das guias, prepararEstado() monta:
     e.todos:  a lista única de módulos ({chave, via, tipo, nome, host, hosts, no_ar, wifi, visto_ha, ip, e, leitura, clima})
     e.solo, e.clima, e.rega: o formato das guias comuns, com a notícia mais nova de cada um (Wi-Fi ou rádio)
     e.avisos: [{nivel: "erro"|"alerta", texto, chave}] para a faixa de avisos do Painel
   e esconde as guias dos tipos que não existem.
   ===================================================================== */
const TIPOS_MODULO = {
  sabia: {nome: "Sabiá", papel: "Rega e estação"},
  sabialite: {nome: "Sabiá Lite", papel: "Rega"},
  bemtevi: {nome: "Bem-te-vi", papel: "Estação do tempo"},
  joaodebarro: {nome: "João-de-Barro", papel: "Umidade do solo"}
};
const TIPO_DO_RADIO = {solo: "joaodebarro", clima: "bemtevi", rega: "sabialite"};
const ESTADO_SOLO = {encharcado: "Encharcado", ideal: "Ideal", atencao: "Atenção", critico: "Crítico"};
const HORAS_SEM_RESPOSTA = 2;

// Clima do Sabiá Completo no formato da guia Clima
function climaDoSabia(c, tempo) {
  if (!c) return null;
  return {temperatura: c.tempC, umidade: c.umidadePct, pressao: c.pressaoHpa, luz: c.lux, chuva_hoje_mm: c.chuvaHojeMm,
    vento_ms: c.ventoMs, rajada_ms: c.rajadaMs, tempo};
}

// Nome e ligado/desligado dos setores de cada Sabiá (lidos do /api/config dele pela guia Rega)
const setoresDoSabia = {};

// Rega do Sabiá / Sabiá Lite no formato da guia Rega
function regaDoSabia(s, cfg) {
  const atual = s.atual;
  const fila = (s.fila || []).map(f => f.setor);
  const setores = (s.setores || []).map((x, k) => ({n: k + 1, nome: (cfg && cfg[k] && cfg[k].nome) || "Setor " + (k + 1), ativo: !(cfg && cfg[k] && cfg[k].ativo === false),
    duracao_min: cfg && cfg[k] ? cfg[k].duracaoMin : null,
    ligado: !!atual && atual.setor === k + 1, restante_s: atual && atual.setor === k + 1 ? atual.restanteS : 0, saldo_pct: x.saldoPct, proxima: x.proxima}));
  const p = s.proximaRega;
  return {bomba: !!(atual && atual.bomba), fila, setores, proxima: p ? p.quando + ", " + p.hora : "", pausa_chuva_dias: s.pausaChuvaDias || 0,
    retomada: s.retomada || null, fase: atual ? atual.fase : "", adiando_chuva: !!s.adiandoPorChuva};
}

// Estado antigo (o controlador não responde): não mostrar como se estivesse regando agora
const semRega = x => Object.assign({}, x, {atual: null, fila: [], retomada: null});

// Setor que o controlador está regando agora (null = nada, ou sem notícia)
function regandoAgora(m) {
  if (m.wifi) return m.e && m.e.atual ? m.e.atual.setor : null;
  const s = m.regaRadio && m.regaRadio.setores.find(s => s.ligado);
  return s ? s.n : null;
}

// Leitura de um João-de-Barro pelo Wi-Fi, no formato da guia Solo (null = ainda sem leitura)
function soloDoJoao(m, agora) {
  const l = m.e && m.e.leitura;
  if (!l || (l.umidade == null && !l.falha)) return null;
  return {tempo: l.tempo > HORA_MINIMA ? l.tempo : agora - (m.wifi_ha || 0), falha: !!l.falha,
    umidade: l.falha ? null : l.umidade, estado: l.falha ? null : l.estado,
    bateria: l.bateria_mV != null && l.bateria_mV < 2500 ? null : l.bateria};  // abaixo de 2,5 V: divisor não ligado
}

// Módulo da lista pelo nome de rede (o atual ou o que ele usava no rádio)
const moduloDoHost = host => ((app.estado && app.estado.todos) || []).find(m => m.hosts.includes(host));
// Posição guardada no mapa: pelo nome de rede atual ou pelo antigo
const noMapa = (tabela, m) => tabela[m.hosts.find(h => tabela[h])];
// Quem já saiu da lista mas tem registro: "radio-solo-3", "radio-bemtevi-1"...
function doHostAntigo(host) {
  const r = /^radio-(solo|clima|rega|joaodebarro|bemtevi|sabialite)-(\d+)$/.exec(host);
  if (!r) return null;
  const tipo = TIPO_DO_RADIO[r[1]] || r[1];
  return {tipo, nome: ({joaodebarro: "Sensor", bemtevi: "Estação", sabialite: "Sabiá Lite"}[tipo] || "Módulo") + " " + r[2] + " (rádio)"};
}

// Uma linha curta que diz como o módulo está
function resumoModulo(m, e) {
  const x = m.e;
  if (m.tipo === "joaodebarro") {
    const l = m.leitura;
    if (l && l.falha) return "sensor com defeito";
    if (!l || l.umidade == null) return x || m.no_ar ? "sem leitura" : "sem dados ainda";
    return num(l.umidade, 1) + "% · " + (ESTADO_SOLO[l.estado] || "–") + (l.bateria ? " · bateria " + (l.bateria === "media" ? "média" : l.bateria) : "");
  }
  if (m.tipo === "bemtevi" && m.clima) {
    const c = m.clima;
    return [c.temperatura != null && num(c.temperatura, 1) + " °C", c.umidade != null && num(c.umidade) + "%", c.chuva_hoje_mm != null && num(c.chuva_hoje_mm, 1) + " mm hoje"].filter(Boolean).join(" · ") || "sem leitura";
  }
  if ((m.tipo === "sabia" || m.tipo === "sabialite") && m.regaRadio) {  // só no rádio
    if (!m.regaRadio.recente) return "sem notícia " + ha(m.regaRadio.idade_s);
    const s = m.regaRadio.setores.find(s => s.ligado);
    return s ? "Regando setor " + s.n + " · " + Math.ceil(s.restante_s / 60) + " min" : "Parado";
  }
  if (!x) return m.no_ar ? "" : "sem dados ainda";
  if (m.tipo === "sabia" || m.tipo === "sabialite") {
    if (!m.wifi) return "sem notícia da rega";
    if (x.atual) return "Regando setor " + x.atual.setor + " · " + Math.ceil((x.atual.restanteS || 0) / 60) + " min";
    if (x.retomada) return "Esperando para retomar a rega";
    if (x.pausaChuvaDias) return "Pausa por chuva: " + x.pausaChuvaDias + (x.pausaChuvaDias > 1 ? " dias" : " dia");
    return x.proximaRega ? "Próxima rega: " + x.proximaRega.quando + ", " + x.proximaRega.hora : "Parado";
  }
  return "";
}

// Avisos de um módulo (o que a pessoa precisa olhar)
function avisosDoModulo(m) {
  const a = [], x = m.e, n = m.nome;
  const add = (nivel, texto) => a.push({nivel, texto: n + ": " + texto, chave: m.chave});
  if (!m.no_ar && (m.visto_ha == null || m.visto_ha > HORAS_SEM_RESPOSTA * 3600))
    add("alerta", m.visto_ha == null ? "ainda não respondeu" : "sem resposta " + ha(m.visto_ha));
  if (m.tipo === "joaodebarro" && m.leitura) {
    const l = m.leitura;
    if (l.falha) add("erro", "sensor de umidade com defeito (confira o fio)");
    if (l.estado === "critico") add("erro", "solo seco (" + num(l.umidade, 1) + "%)");
    if (l.bateria === "fraca") add("alerta", "bateria fraca");
  }
  if (!x) return a;
  if (m.tipo === "joaodebarro" && x.nuvem && x.nuvem.ligada && x.nuvem.erro) add("alerta", "Drive: " + x.nuvem.erro);
  if (m.tipo === "bemtevi") {
    const r = x.registro || {};
    if (r.ok === false) add("erro", "o registro não está gravando");
    if (r.erro_drive) add("alerta", "Drive: " + r.erro_drive);
    if (x.nuvem && x.nuvem.ligada && x.nuvem.erro && !r.erro_drive) add("alerta", "Drive: " + x.nuvem.erro);
  }
  if (m.tipo === "sabia" || m.tipo === "sabialite") {
    const s = x.sistema || {};
    if (x.retomada && m.wifi) add("alerta", "faltou energia; esperando para retomar a rega");
    if (s.rtcSemBateria) add("alerta", "a bateria do relógio está fraca");
    if (s.cartaoSd && s.cartaoSd.ok === false) add("erro", "o registro não está gravando");
    if (s.drive && s.drive.ativo && s.drive.erro) add("alerta", "Drive: " + s.drive.erro);
    if (x.sessao && x.sessao.senhaPadrao) add("alerta", "ainda está com a senha de fábrica");
  }
  return a;
}

prepararEstado(e => {
  const todos = [];
  const quantos = {};
  const gemeos = {};  // lugar do módulo no Wi-Fi -> nomes de rede que ele usava só no rádio
  for (const r of e.rede || []) if (r.mesmo_que != null) (gemeos[r.mesmo_que] = gemeos[r.mesmo_que] || []).push(r.host);
  for (const r of e.rede || []) {
    if (r.mesmo_que != null) continue;  // é o mesmo que um do Wi-Fi: aparece uma vez só
    const t = TIPOS_MODULO[r.tipo] ? r.tipo : "outro";
    quantos[t] = (quantos[t] || 0) + 1;
    const x = r.estado || null;
    // "radio-<tipo>-<id>": módulo que fala só pelo rádio, com lugar na lista para ter os Ajustes no Ninho
    const soRadio = /^radio-/.test(r.host || "");
    todos.push({chave: "w" + r.i, i: r.i, via: soRadio ? "radio" : "wifi", tipo: t, host: r.host, hosts: [r.host].concat(gemeos[r.i] || []),
      ip: r.ip, no_ar: !!r.no_ar, wifi: !soRadio && !!r.no_ar, wifi_ha: soRadio ? null : r.visto_ha, visto_ha: r.visto_ha, senha: !!r.senha,
      nome: r.sensor || r.nome || (x && x.nome) || (TIPOS_MODULO[t] ? TIPOS_MODULO[t].nome : r.host) + (quantos[t] > 1 ? " " + quantos[t] : ""), e: x});
  }
  for (const r of e.modulos || []) {
    const tipo = TIPO_DO_RADIO[r.tipo] || "outro";
    const host = "radio-" + tipo + "-" + r.id;
    let m = todos.find(x => r.w != null ? x.i === r.w : x.hosts.includes(host));
    if (!m) {
      m = {chave: host, via: "radio", tipo, host, hosts: [host], nome: r.nome, no_ar: false, wifi: false, visto_ha: null, e: null};
      todos.push(m);
    }
    if (!m.hosts.includes(host)) m.hosts.push(host);
    m.radio = r.id;
    const haRadio = r.visto ? Math.max(0, e.agora - r.visto) : null;
    if (haRadio != null && (m.visto_ha == null || haRadio < m.visto_ha)) m.visto_ha = haRadio;
    m.no_ar = m.no_ar || !!r.no_ar;
  }
  e.todos = todos;

  // Solo: uma leitura por sensor, a mais nova (o Wi-Fi ganha no empate: a mesma chega pelos dois)
  const soloRadio = e.solo || [];
  e.solo = [];
  for (const m of todos.filter(m => m.tipo === "joaodebarro")) {
    const wifi = soloDoJoao(m, e.agora);
    const radio = soloRadio.find(s => (m.i != null && s.w === m.i) || m.hosts.includes("radio-joaodebarro-" + s.id));
    const l = radio && (!wifi || radio.tempo > wifi.tempo + 60) ? radio : wifi;
    if (!l) continue;
    m.leitura = l;
    // id = o que o /api/historico entende: "solo-w<lugar>" ou "solo-<número de rádio>"
    e.solo.push({id: m.i != null ? m.chave : m.radio, nome: m.nome, umidade: l.umidade, estado: l.estado, falha: !!l.falha, bateria: l.bateria, tempo: l.tempo});
  }

  // Clima: a estação com a notícia mais nova. O Wi-Fi manda mais medidas: vale até 10 min mais velho que o rádio.
  const climaRadio = e.clima || null;
  const idadeWifi = m => m.wifi_ha == null ? 1e12 : m.wifi_ha;
  const estacao = todos.filter(m => m.tipo === "bemtevi" && m.e && m.e.clima).sort((a, b) => idadeWifi(a) - idadeWifi(b))[0];
  let btv = null;
  if (estacao) {
    const c = estacao.e.clima;
    btv = estacao.clima = Object.assign({}, c, {tempo: c.tempo > HORA_MINIMA ? c.tempo : e.agora - (estacao.wifi_ha || 0)});
  }
  if (climaRadio) {
    const m = todos.find(x => climaRadio.w != null ? x.i === climaRadio.w : x.hosts.includes("radio-bemtevi-" + climaRadio.id));
    if (!btv || climaRadio.tempo > btv.tempo + 600) { btv = climaRadio; if (m) m.clima = climaRadio; }
  }
  const sabia = todos.find(m => m.tipo === "sabia" && m.e && m.e.clima);
  const doSabia = sabia ? climaDoSabia(sabia.e.clima, e.agora - (sabia.wifi_ha || 0)) : null;
  e.clima = btv && !(doSabia && sabia.wifi && e.agora - btv.tempo > 3600) ? btv : doSabia || btv;

  // Rega: o aviso pelo rádio só entra quando o Sabiá Lite não está respondendo no Wi-Fi
  let regaRadio = e.rega && e.rega.via === "radio" ? e.rega : null;
  if (regaRadio) {
    const m = todos.find(x => regaRadio.w != null ? x.i === regaRadio.w : x.hosts.includes("radio-sabialite-" + regaRadio.id));
    if (m && m.wifi && m.e && m.e.setores) regaRadio = null;
    else if (m) { m.regaRadio = regaRadio; regaRadio.nome = m.nome; }
  }
  e.regaRadio = regaRadio;
  e.regas = todos.filter(m => (m.tipo === "sabia" || m.tipo === "sabialite") && m.e && m.e.setores && !m.regaRadio)
    .map(m => Object.assign({modulo: m}, regaDoSabia(m.wifi ? m.e : semRega(m.e), setoresDoSabia[m.i])));
  e.rega = regaRadio || e.regas[0] || null;

  e.avisos = todos.flatMap(avisosDoModulo);

  // Guias só dos tipos que existem (Painel, Histórico e Ajustes sempre)
  const tem = {solo: e.solo.length > 0, clima: !!e.clima, rega: !!e.rega};
  for (const g in tem) $$(`[data-pagina="${g}"]`).forEach(a => a.classList.toggle("oculto", !tem[g]));
});

// Modo demonstração: dois João-de-Barro, um Bem-te-vi e um Sabiá no Wi-Fi e um sensor só no rádio
registrarGuia("ninho", {
  demo: agora => ({clima: null, rega: null,
    solo: [{id: 3, w: 5, umidade: 44.1, estado: "atencao", bateria: "media", tempo: agora - 900}],
    modulos: [{id: 3, w: 5, tipo: "solo", nome: "Sensor 3", visto: agora - 900, no_ar: true}],
    configs: [{i: 0, conhecida: true, entregue: agora - 7200, via: "wifi"}, {i: 3, conhecida: true, entregue: agora - 3600, via: "wifi"},
      {i: 5, conhecida: true, pendente: true, salvo: agora - 900}], lora: {ligado: true, recebidas: 128, enviadas: 3, rssi: -97, snr: 6.5}, rede: [
    {i: 0, tipo: "joaodebarro", host: "joaodebarro", nome: "Café gotejo", senha: true, ip: "192.168.0.41", no_ar: true, visto_ha: 40, visto: agora - 40,
      estado: {nome: "Café gotejo", leitura: {umidade: 58.4, estado: "ideal", bateria: "boa", tempo: agora - 600}, nuvem: {ligada: true, ultimo: agora - 3000}}},
    {i: 1, tipo: "joaodebarro", host: "joaodebarro-2", nome: "Café alto", ip: "192.168.0.42", no_ar: true, visto_ha: 70, visto: agora - 70,
      estado: {nome: "Café alto", leitura: {umidade: 28.2, estado: "critico", bateria: "fraca", tempo: agora - 1500}}},
    {i: 2, tipo: "bemtevi", host: "bemtevi", nome: "", ip: "192.168.0.43", no_ar: true, visto_ha: 20, visto: agora - 20,
      estado: {nome: "Estação", clima: {temperatura: 27.4, umidade: 64, pressao: 1012, chuva_hoje_mm: 3.2, vento_ms: 2.5, rajada_ms: 6.1, luz: 42000,
        raio_km: 8, raios_hora: 14, raio_tendencia: "aproximando", raios_hoje: 37, tempo: agora - 60},
        registro: {ok: true, cartao: true, dias: 12}}},
    {i: 3, tipo: "sabia", host: "sabia", nome: "Sabiá do café", senha: true, ip: "192.168.0.50", no_ar: true, visto_ha: 10, visto: agora - 10,
      estado: {versao: "0.4.0", sistema: {drive: {ativo: true, erro: null}, cartaoSd: {ok: true}}, sessao: {senhaPadrao: false},
        atual: {setor: 2, fase: "regando", restanteS: 840, duracaoS: 2400, bomba: true}, fila: [{setor: 3, duracaoS: 1800}],
        proximaRega: {programa: "A", hora: "06:00", quando: "amanhã"}, pausaChuvaDias: 0, retomada: null,
        clima: {tempC: 27.9, umidadePct: 61, chuvaHojeMm: 3.0}, setores: [1, 2, 3, 4, 5, 6, 7, 8].map(n => ({saldoPct: 50 + n * 4, proxima: null}))}},
    {i: 4, tipo: "sabialite", host: "sabialite", nome: "", ip: "192.168.0.51", no_ar: false, visto_ha: 4 * 3600, visto: agora - 4 * 3600, estado: null},
    {i: 5, tipo: "joaodebarro", host: "radio-joaodebarro-3", nome: "Café baixo", no_ar: true, visto_ha: 900, visto: agora - 900, estado: null}
  ]})
});

/* ---------------------------------------------------------------------
   Ajustes › Módulos: procurar, adicionar pelo endereço, renomear, esquecer
   --------------------------------------------------------------------- */
function desenharListaModulos() {
  const l = app.estado && app.estado.lora;
  definir("loraStatus", !l ? "–" : !l.ligado ? "não encontrado (o Ninho segue com Wi-Fi e ESP-NOW)" :
    "ouvindo · " + (l.recebidas || 0) + " recebidas" + (l.rssi != null ? " · sinal " + Math.round(l.rssi) + " dBm" : ""));
  const lista = $("listaModulosAjustes");
  if (!lista || lista.contains(document.activeElement)) return;  // não apaga o que a pessoa digita
  const ms = ((app.estado && app.estado.todos) || []).filter(m => m.via === "wifi");
  lista.innerHTML = ms.length ? ms.map(m => `<div class="item" style="flex-wrap:wrap">
      <span style="flex:1;min-width:160px"><b>${texto(m.nome)}</b><br><span class="suave pequeno">${(TIPOS_MODULO[m.tipo] || {nome: m.tipo}).nome} · ${texto(m.host)}${m.ip ? " · " + texto(m.ip) : ""}</span></span>
      <span class="acoes-item">
        <button type="button" class="btn contorno" data-renomear="${m.i}" data-nome="${texto(m.nome)}">Renomear</button>
        <button type="button" class="btn perigo" data-esquecer="${m.i}" data-nome="${texto(m.nome)}">Esquecer</button>
      </span></div>`).join("") : `<p class="suave">Nenhum módulo no Wi-Fi ainda.</p>`;
}

async function acaoModulos(caminho, corpo, ok) {
  try { await api(caminho, corpo); toast(ok); setTimeout(atualizar, 1500); }
  catch (e) { toast(e.message); }
}

if ($("listaModulosAjustes")) {
  $("listaModulosAjustes").addEventListener("click", ev => {
    const b = ev.target.closest("button");
    if (!b) return;
    if (b.dataset.renomear) {
      const nome = prompt("Novo nome do módulo:", b.dataset.nome);
      if (nome != null) acaoModulos("/api/modulos/nome", {i: Number(b.dataset.renomear), nome: nome.trim().slice(0, 31)}, "Nome trocado.");
    }
    if (b.dataset.esquecer) confirmar("Esquecer " + b.dataset.nome + "?",
      "Ele sai da lista. Se ainda estiver no Wi-Fi, volta na próxima procura.", "Esquecer",
      () => acaoModulos("/api/modulos/esquecer", {i: Number(b.dataset.esquecer)}, "Módulo esquecido."));
  });
  aoClicar("btnProcurarModulos", () => acaoModulos("/api/modulos/procurar", {}, "Procurando… os módulos aparecem em alguns segundos."));
  aoClicar("btnAdicionarModulo", () => {
    const endereco = $("novoEndereco").value.trim().replace(/^https?:\/\//, "").replace(/\/.*$/, "");
    if (!endereco) return toast("Digite o endereço do módulo.");
    acaoModulos("/api/modulos/adicionar", {endereco, tipo: $("novoTipo").value}, "Módulo adicionado.");
    $("novoEndereco").value = "";
  });
}
GUIAS.ninho.estado = GUIAS.ninho.preencherAjustes = () => { desenharListaModulos(); desenharGruposModulos(); };
