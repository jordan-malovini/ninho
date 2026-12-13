/* =====================================================================
   NINHO: Ajustes de cada módulo, pela página do Ninho.
   Ajustes › Configurar módulos: tocar num módulo abre a TELA DE AJUSTES DELE (a mesma da página
   do módulo), servida pelo Ninho DA MEMÓRIA: a página vem embutida no firmware do Ninho e os
   ajustes são a cópia guardada no Ninho (configs.cpp). Abre na hora, mesmo com o módulo longe,
   dormindo ou só no rádio. Salvar guarda no Ninho e entrega ao módulo: pelo Wi-Fi na hora; pelo
   rádio quando ele der notícia. A faixa acima da tela mostra se já chegou (e.configs).
   A senha do módulo (pedida uma vez) é para o Ninho ler os ajustes e entregar pelo Wi-Fi.
   Também dá para copiar os ajustes de um módulo para outro do mesmo tipo.
   ===================================================================== */

// Pede ao módulo i pelo Ninho (o Ninho entra com a senha guardada)
function pedirModulo(i, metodo, caminho, corpo) {
  if (DEMO) return demoModulo(i, metodo, caminho, corpo);
  return api("/api/modulo", corpo === undefined ? {i, metodo, caminho} : {i, metodo, caminho, corpo});
}
const ehSabia = tipo => tipo === "sabia" || tipo === "sabialite";
const lerAjustesModulo = m => pedirModulo(m.i, "GET", "/api/config");
const gravarAjustesModulo = (m, c) => pedirModulo(m.i, ehSabia(m.tipo) ? "PUT" : "POST", "/api/config", c);

// O que não se copia de um módulo para outro (cada um tem o seu)
const NAO_COPIAR = {
  sabia: ["rede", "seguranca", "registro.driveUrl", "estacao.latitude", "estacao.longitude"],
  sabialite: ["rede", "seguranca", "registro.driveUrl", "estacao.latitude", "estacao.longitude"],
  joaodebarro: ["nome", "casa_nome", "ap_nome", "nuvem_url", "seco_mV", "molhado_mV"],
  bemtevi: ["nome", "casa_nome", "ap_nome", "nuvem_url"]
};

const pegar = (o, caminho) => caminho.split(".").reduce((v, k) => v == null ? undefined : v[k], o);
function por(o, caminho, valor) {
  const ks = caminho.split("."), ultimo = ks.pop();
  const alvo = ks.reduce((v, k) => v[k], o);
  if (valor === undefined) delete alvo[ultimo]; else alvo[ultimo] = valor;
}
const copiaFunda = o => JSON.parse(JSON.stringify(o));

/* --------------------------- grupos na página --------------------------- */

// Os módulos com lugar na lista do Ninho (Wi-Fi e os que falam só pelo rádio): todos têm Ajustes
function modulosDoWifi() { return ((app.estado && app.estado.todos) || []).filter(m => m.i != null); }
function moduloPorI(i) { return modulosDoWifi().find(m => m.i === i); }

// Ajustes › "Configurar módulos": um cartão por módulo. Tocar abre a TELA DAQUELE MÓDULO, que ocupa a
// área dos Ajustes (os outros grupos somem até voltar por "‹ Ajustes").
let moduloAberto = null;  // i do módulo cuja tela está aberta

function desenharGruposModulos() {
  const caixa = $("ajustesDosModulos");
  if (!caixa) return;
  const ms = modulosDoWifi();
  caixa.innerHTML = `<p class="titulo-secao" style="margin:6px 2px 0">Configurar módulos</p>` + (ms.length ? `<div class="cartoes-config">${ms.map(m => `
    <button type="button" class="cartao config-modulo${m.no_ar ? "" : " fora"}" data-abrir="${m.i}">
      <span><b>${texto(m.nome)}</b><span class="suave pequeno">${(TIPOS_MODULO[m.tipo] || {nome: m.tipo}).nome}${m.via === "radio" ? " · rádio" : ""}${m.no_ar ? "" : " · fora do ar"}${situacaoConfig(m.i).pendente ? ` · <span class="alerta-texto">ajustes esperando para ir</span>` : m.senha || m.via === "radio" || situacaoConfig(m.i).conhecida ? "" : " · falta a senha"}</span></span>
      <span class="seta" aria-hidden="true">›</span></button>`).join("")}</div>`
    : `<p class="suave pequeno">Nenhum módulo no Wi-Fi ainda.</p>`);
  if (moduloAberto != null) {
    const m = moduloPorI(moduloAberto);
    if (!m) return fecharTelaModulo();
    mostrarSituacao(m);
    definir("telaModuloInfo", (TIPOS_MODULO[m.tipo] || {nome: m.tipo}).nome + (m.no_ar ? " · no ar" : " · fora do ar") + (m.ip ? " · " + m.ip : ""));
  }
}

function telaModulo() {
  let t = $("telaModulo");
  if (!t) {
    t = document.createElement("div");
    t.id = "telaModulo";
    t.className = "tela-modulo-caixa oculto";
    t.dataset.solto = "";
    t.innerHTML = `<div class="cabeca-modulo"><button type="button" class="btn contorno voltar" data-acao="voltar">‹ Ajustes</button>
      <div><h3 id="telaModuloNome"></h3><p class="suave pequeno" id="telaModuloInfo"></p></div></div>
      <div class="situacao-config" id="telaModuloSituacao"></div>
      <div class="corpo-modulo"></div>`;
    $("formAjustes").appendChild(t);
    t.addEventListener("click", cliqueTelaModulo);
  }
  return t;
}

// Situação dos ajustes deste módulo no Ninho (e.configs, configs.cpp)
const situacaoConfig = i => ((app.estado && app.estado.configs) || []).find(c => c.i === i) || {};
const horaCurta = t => new Date(t * 1000).toLocaleString("pt-BR", {day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit"});
function mostrarSituacao(m) {
  const c = situacaoConfig(m.i), el = $("telaModuloSituacao");
  if (!el) return;
  let cls = "ok", txt;
  if (c.erro && !c.pendente) { cls = "erro"; txt = `O ${texto(m.nome)} recusou a última mudança: ${texto(c.erro)}. Os ajustes mostrados voltaram a ser os dele.`; }
  else if (c.pendente) {
    cls = "pendente";
    txt = `Salvo no Ninho${c.salvo ? " às " + horaCurta(c.salvo) : ""}. <b>Esperando para ir ao ${texto(m.nome)}</b>: ` +
      (m.via === "wifi" && m.no_ar ? "o Ninho tenta de novo pelo Wi-Fi a cada 2 minutos." : "vai pelo rádio quando ele der notícia (o João-de-Barro, na próxima leitura).") +
      (c.erro ? ` Última tentativa: ${texto(c.erro)}.` : "");
  } else if (c.entregue) txt = `Ajustes em dia: entregues ${c.via === "radio" ? "pelo rádio" : "pelo Wi-Fi"} em ${horaCurta(c.entregue)}.`;
  else if (c.conhecida) txt = `Ajustes lidos do ${texto(m.nome)}. Ao salvar, o Ninho entrega ao módulo.`;
  else { cls = ""; txt = ""; }
  el.className = "situacao-config " + cls;
  el.innerHTML = txt;
  el.classList.toggle("oculto", !txt);
}

function abrirTelaModulo(i) {
  const m = moduloPorI(i);
  if (!m) return;
  moduloAberto = i;
  const t = telaModulo();
  definir("telaModuloNome", m.nome);
  definir("telaModuloInfo", (TIPOS_MODULO[m.tipo] || {nome: m.tipo}).nome + (m.no_ar ? " · no ar" : " · fora do ar") + (m.ip ? " · " + m.ip : ""));
  $("formAjustes").classList.add("vendo-modulo");
  t.classList.remove("oculto");
  $("tituloPagina").textContent = "Ajustes · " + m.nome;
  mostrarSituacao(m);
  abrirGrupoModulo(i, true);
  // Enquanto a tela está aberta, a situação (entregue/pendente) é conferida a cada 4 s
  clearInterval(abrirTelaModulo.relogio);
  abrirTelaModulo.relogio = setInterval(() => { if (moduloAberto == null) clearInterval(abrirTelaModulo.relogio); else if (!DEMO) atualizar(); }, 4000);
  window.scrollTo(0, 0);
}

function fecharTelaModulo() {
  moduloAberto = null;
  const t = $("telaModulo");
  if (t) { t.classList.add("oculto"); t.querySelector(".corpo-modulo").innerHTML = ""; }
  telaAtual = null;
  $("formAjustes").classList.remove("vendo-modulo");
  if (app.pagina === "ajustes") $("tituloPagina").textContent = "Ajustes";
}

if ($("ajustesDosModulos")) $("ajustesDosModulos").addEventListener("click", ev => {
  const b = ev.target.closest("[data-abrir]");
  if (b) abrirTelaModulo(Number(b.dataset.abrir));
});
window.addEventListener("hashchange", () => { if (moduloAberto != null) fecharTelaModulo(); });

function formSenha(m, erro) {
  return `<p class="ajuda">Digite a senha dos Ajustes do ${texto(m.nome)} (a mesma da página dele). O Ninho guarda e não pede de novo.</p>
    <div class="campo"><label for="amSenha${m.i}">Senha do módulo</label><input type="password" id="amSenha${m.i}" autocomplete="off"></div>
    ${erro ? `<div class="aviso erro">${texto(erro)}</div>` : ""}
    <button type="button" class="btn" data-acao="senha">Guardar a senha</button>`;
}

// ---------------------------------------------------------------------
// A tela de Ajustes do módulo, COMO PARTE DA PÁGINA DO NINHO: o HTML e as funções vêm da
// página do próprio módulo (ajustes-modulos-gerado.js, tools/extrair_ajustes.py) e rodam
// sobre a cópia dos ajustes guardada no Ninho. Salvar manda ao Ninho (/m/<n>/api/config),
// que entrega pelo Wi-Fi na hora ou pelo rádio quando o módulo der notícia (configs.cpp).
// ---------------------------------------------------------------------
let telaAtual = null;  // {i, tipo, obj, ctx, raiz}
const estiloPronto = {};

async function lerAjustesDoNinho(m) {
  if (DEMO) return demoModulo(m.i, "GET", "/api/config");
  return api("/m/" + m.i + "/api/config");
}
async function salvarAjustesNoNinho(m, doc) {
  if (DEMO) { await demoModulo(m.i, "PUT", "/api/config", doc); return {ok: true, entregue: m.via === "wifi" && m.no_ar}; }
  const r = await fetch(endereco("/m/" + m.i + "/api/config"), {method: ehSabia(m.tipo) ? "PUT" : "POST",
    headers: {"Content-Type": "application/json", "X-Token": token}, body: JSON.stringify(doc)});
  const dados = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(dados.erro || "erro " + r.status);
  return dados;
}

function barraModulo(sujo) {
  const b = $("telaModuloBarra");
  if (b) b.classList.toggle("oculto", !sujo);
}

async function abrirGrupoModulo(i, forcar) {
  const m = moduloPorI(i);
  if (!m || moduloAberto !== i) return;
  const corpo = telaModulo().querySelector(".corpo-modulo");
  const def = AJUSTES_DOS_MODULOS[m.tipo];
  if (!def) { corpo.innerHTML = `<p class="suave">O Ninho não tem a tela de ajustes deste tipo de módulo.</p>`; return; }
  if (m.via === "wifi" && !m.senha && !situacaoConfig(i).conhecida && !DEMO) { corpo.innerHTML = formSenha(m); return; }
  if (telaAtual && telaAtual.i === i && !forcar) return;
  let config;
  try { config = await lerAjustesDoNinho(m); }
  catch (e) { corpo.innerHTML = `<div class="aviso">${texto(e.message)}</div>`; return; }
  if (moduloAberto !== i) return;
  if (!estiloPronto[m.tipo]) {
    const st = document.createElement("style");
    st.textContent = def.css;
    document.head.appendChild(st);
    estiloPronto[m.tipo] = true;
  }
  const outros = modulosDoWifi().filter(o => o.tipo === m.tipo && o.i !== m.i);
  corpo.innerHTML = `<div class="ajustes-modulo" data-tipo="${m.tipo}"><p id="avisoLeitura" class="oculto"></p>
      <div id="formAjustes" style="display:flex;flex-direction:column;gap:10px">${def.html}</div></div>
    <div class="barra-modulo oculto" id="telaModuloBarra"><p>Ajustes do ${texto(m.nome)} não salvos.</p>
      <button type="button" class="btn contorno" data-acao="descartar">Descartar</button>
      <button type="button" class="btn" data-acao="salvar">Salvar e enviar</button></div>
    ${outros.length ? `<div class="duas"><div class="campo"><label for="amCopiar${i}">Copiar os ajustes deste para</label><select id="amCopiar${i}">${outros.map(o => `<option value="${o.i}">${texto(o.nome)}</option>`).join("")}</select></div>
      <div class="campo"><span class="rotulo">&nbsp;</span><button type="button" class="btn contorno" data-acao="copiar">Copiar</button></div></div>
      <p class="ajuda">Nome, Wi-Fi, senhas, endereço do Drive e calibração do sensor não são copiados: cada módulo fica com os seus.</p>` : ""}
    <div class="downloads">${m.via === "wifi" && m.ip ? `<a class="btn contorno" href="http://${texto(m.ip)}/" target="_blank" rel="noopener">Abrir a página dele</a>
      <button type="button" class="btn contorno" data-acao="recarregar">Ler de novo do módulo</button>
      <button type="button" class="btn contorno" data-acao="sair">Esquecer a senha</button>` : ""}</div>`;
  const raiz = corpo.querySelector(".ajustes-modulo");
  // O que a tela do módulo espera da página dele, feito pelo Ninho
  const estado = Object.assign({versao: m.versao || "–", setores: [], fila: [], pausaChuvaDias: 0}, m.e || {}, {sessao: {logado: true}});
  estado.sistema = Object.assign({ip: m.via === "radio" ? "pelo rádio" : (m.ip || "–")}, estado.sistema || {});
  const ctx = {
    estadoApp: {config, rascunho: JSON.parse(JSON.stringify(config)), sujo: false, estado, logado: true, pagina: "ajustes"},
    app: {config, estado, sujo: false, pagina: "ajustes"},
    toast, confirmar, endereco: c => c, exigirLogin: () => true, GUIAS: {}, desenharPainel() {}, entrar() {},
    marcarSujo: v => { ctx.estadoApp.sujo = ctx.app.sujo = v !== false; barraModulo(v !== false); },
    preencherSeAjustes: () => obj.desenhar && obj.desenhar(),
    // Botões que agem no módulo na hora (pausa por chuva, acertar hora...): pelo Ninho, se ele estiver no Wi-Fi
    enviar: async (c, ok) => {
      try { await pedirModulo(m.i, "POST", "/api/comando", c); toast(ok || "Pedido enviado."); }
      catch (e) { toast(m.via === "radio" ? "Isso precisa do módulo no Wi-Fi; os ajustes vão pelo rádio ao salvar." : e.message); }
    },
    api: {salvarConfig: doc => salvarAjustesNoNinho(m, doc), config: () => lerAjustesDoNinho(m)}
  };
  const obj = def.criar(raiz, ctx);
  telaAtual = {i, tipo: m.tipo, obj, ctx, raiz, config};
  try {
    if (obj.desenhar) obj.desenhar();
    else obj.preencher(config);
  } catch (e) { console.error(e); }
  raiz.addEventListener("input", () => { ctx.estadoApp.sujo = ctx.app.sujo = true; barraModulo(true); });
  raiz.addEventListener("change", () => { ctx.estadoApp.sujo = ctx.app.sujo = true; barraModulo(true); });
}

async function salvarTelaModulo() {
  const t = telaAtual, m = t && moduloPorI(t.i);
  if (!m) return;
  let doc;
  if (t.obj.validar) {
    const erro = t.obj.validar();
    if (erro) return toast(erro);
    doc = t.ctx.estadoApp.rascunho;
  } else {
    const invalido = t.raiz.querySelector("input:invalid");
    if (invalido) { const g = invalido.closest("details.grupo"); if (g) g.open = true; invalido.focus(); return toast("Há um valor fora da faixa."); }
    doc = t.obj.ler();
    // Senhas (o João-de-Barro lê as dele fora do formulário): só vão se preenchidas
    for (const [id, k] of [["cCasaSenha", "casa_senha"], ["cSenhaAjustes", "senha_ajustes"], ["cSenhaWifi", "senha_wifi"]]) {
      const el = t.raiz.querySelector("#" + id);
      if (el && el.value) doc[k] = el.value;
    }
    if (doc.nuvem && !/^https:\/\//.test(doc.nuvem_url || "")) return toast("Informe o endereço do Apps Script para usar o Drive.");
  }
  try {
    const r = await salvarAjustesNoNinho(m, doc);
    toast(r.entregue ? "Ajustes salvos e enviados ao " + m.nome + "." : "Ajustes salvos no Ninho: vão ao " + m.nome + (m.via === "radio" ? " pelo rádio quando ele der notícia." : " assim que ele responder."));
    barraModulo(false);
    if (DEMO) {  // a faixa de situação na demonstração
      const c = (app.estado.configs = app.estado.configs || []).find(x => x.i === m.i) || (app.estado.configs.push({i: m.i}), app.estado.configs[app.estado.configs.length - 1]);
      Object.assign(c, {conhecida: true, pendente: !r.entregue, salvo: Math.floor(Date.now() / 1000), entregue: r.entregue ? Math.floor(Date.now() / 1000) : c.entregue, via: r.entregue ? "wifi" : c.via, erro: ""});
      mostrarSituacao(m); desenharGruposModulos();
    } else atualizar();
    abrirGrupoModulo(m.i, true);
  } catch (e) { toast(e.message); }
}

async function copiarAjustes(origem, destinoI) {
  const destino = moduloPorI(destinoI);
  if (!destino) return;
  const novo = await lerAjustesModulo(origem);
  const dele = await lerAjustesModulo(destino);
  for (const caminho of NAO_COPIAR[origem.tipo] || []) {
    const v = pegar(dele, caminho);
    try { por(novo, caminho, v === undefined ? undefined : copiaFunda(v)); } catch (e) {}
  }
  await gravarAjustesModulo(destino, novo);
}

async function cliqueTelaModulo(ev) {
  const b = ev.target.closest("button[data-acao]");
  if (!b) return;
  if (b.dataset.acao === "voltar") {
    if (telaAtual && (telaAtual.ctx.estadoApp.sujo || telaAtual.ctx.app.sujo))
      return confirmar("Sair sem salvar?", "As mudanças nos ajustes deste módulo se perdem.", "Sair", fecharTelaModulo);
    return fecharTelaModulo();
  }
  if (b.dataset.acao === "salvar") return salvarTelaModulo();
  if (b.dataset.acao === "descartar") return abrirGrupoModulo(moduloAberto, true);
  const i = moduloAberto, m = moduloPorI(i);
  if (!m) return;
  const acao = b.dataset.acao;
  try {
    if (acao === "senha") {
      const senha = $("amSenha" + i).value;
      if (!senha) return toast("Digite a senha do módulo.");
      await api("/api/modulo/senha", {i, senha});
      m.senha = true; toast("Senha guardada.");
      abrirGrupoModulo(i, true);
    } else if (acao === "recarregar") {
      if (!DEMO) await api("/api/modulos/config/ler", {i});
      toast("Ajustes lidos de novo do " + m.nome + ".");
      abrirGrupoModulo(i, true);
    } else if (acao === "copiar") {
      const destino = moduloPorI(Number($("amCopiar" + i).value));
      confirmar("Copiar os ajustes?", `Os ajustes do ${m.nome} vão para o ${destino.nome} (menos nome, Wi-Fi, senhas, Drive e calibração).`, "Copiar", async () => {
        try { await copiarAjustes(m, destino.i); toast("Ajustes copiados para o " + destino.nome + "."); } catch (e) { toast(e.message); }
      });
    } else if (acao === "sair") {
      await api("/api/modulo/sair", {i});
      m.senha = false;
      toast("Senha esquecida."); abrirGrupoModulo(i, true);
    }
  } catch (e) { toast(e.message); }
}

aoClicar("btnHoraTodos", async () => {
  try { await api("/api/modulos/hora", {}); toast("Passando a hora do Ninho para os módulos…"); } catch (e) { toast(e.message); }
});

/* ------------------------- modo demonstração ------------------------- */
const demoAjustes = {
  joaodebarro: {nome: "Café gotejo", cultura: "cafe", profundidade_cm: 20, seco_mV: 2600, molhado_mV: 1100, encharcado: 85, atencao: 45,
    critico: 30, intervalo_min: 30, tempo_ap_min: 10, fuso_min: -180, casa_nome: "Casa", ap_nome: "JoaoDeBarro-Cafe", ap_sempre: false,
    ntp: true, nuvem: true, nuvem_url: "https://script.google.com/...", nuvem_min: 360, janelas: [{inicio_min: 420, duracao_min: 60}, {inicio_min: 1080, duracao_min: 60}]},
  bemtevi: {nome: "Estação", fuso_min: -180, ntp: true, ap_sempre: true, casa_nome: "Casa", nuvem: true, nuvem_url: "", nuvem_min: 360,
    mm_por_basculada: 0.2, ms_por_hz: 0.667},
  sabia: {balancoHidrico: true, adiarPorChuva: true, chuvaAdiarMm: 5,
    programas: [0, 1, 2].map(n => ({ativo: n === 0, inicios: ["05:00", null, null, null], modo: "semana", dias: [1, 1, 1, 1, 1, 1, 1], intervaloDias: 2,
      inicioIntervalo: "2026-11-13", minutos: [40, 40, 0, 40, 0, 40, 0, 40], ajustePct: 100})),
    retomada: {ativa: true, esperaMin: 10, limiteMin: 120},
    bomba: {usar: true, atrasoLigarS: 2, atrasoFecharS: 1, sobreposicaoS: 2, pausaEntreSetoresS: 3},
    setores: [1, 2, 3, 4, 5, 6, 7, 8].map(n => ({nome: "Setor " + n, ativo: true, tipo: "gotejo", duracaoMin: 35, kc: 1, taxaMmH: 2.5, eficienciaPct: 90,
      deficitMinMm: 3, tempoMaxMin: 60, janela: ["00:00", "23:59"], fator: 1})),
    estacao: {mmPorBasculada: 0.2, chuvaEfetivaMinMm: 2, capacidadeSoloMm: 40, latitude: null, longitude: null, ajusteTempC: 0, climaIntervaloMin: 10},
    relogio: {ntp: true, fuso: "America/Sao_Paulo"},
    rede: {wifiNome: "Casa", wifiSenha: "", apNome: "SABIA", apSenha: "", apSempre: false},
    registro: {drive: true, driveUrl: "", envioHoras: 24, diasNoCartao: 7}, seguranca: {sessaoMin: 30}}
};
demoAjustes.sabialite = copiaFunda(demoAjustes.sabia);
const demoAjustesModulo = {};
function demoModulo(i, metodo, caminho, corpo) {
  const m = moduloPorI(i);
  if (caminho === "/api/config" && metodo === "GET") {
    if (!demoAjustesModulo[i]) demoAjustesModulo[i] = Object.assign(copiaFunda(demoAjustes[m.tipo] || {}), m.tipo === "sabia" || m.tipo === "sabialite" ? {} : {nome: m.nome});
    return Promise.resolve(copiaFunda(demoAjustesModulo[i]));
  }
  if (caminho === "/api/config") { demoAjustesModulo[i] = copiaFunda(corpo); return Promise.resolve({ok: true}); }
  return Promise.resolve({ok: true});
}
