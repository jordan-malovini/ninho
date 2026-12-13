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

// Na demonstração (arquivo aberto no computador) a tela vem do arquivo de demonstração do
// módulo, se estiver na mesma pasta: sabia.html, sabia-lite.html, bem-te-vi.html, joao-de-barro.html.
const ARQUIVO_DEMO = {sabia: "sabia.html", sabialite: "sabia-lite.html", bemtevi: "bem-te-vi.html", joaodebarro: "joao-de-barro.html"};
const enderecoTela = m => DEMO ? ARQUIVO_DEMO[m.tipo] + "?embutido" : "m/" + m.i + "/?embutido";

// A tela embutida cresce com o conteúdo (é do mesmo endereço do Ninho, então dá para medir).
function ajustarAltura(f) {
  try {
    const doc = f.contentDocument;
    if (!doc || !doc.body) return;
    // Mede o conteúdo (a página tem altura mínima de "tela cheia", que não serve aqui)
    const conteudo = doc.querySelector(".conteudo") || doc.body;
    const medir = () => { f.style.height = Math.max(200, Math.ceil(conteudo.getBoundingClientRect().height) + 8) + "px"; };
    medir();
    if (!f.observador) { f.observador = new ResizeObserver(medir); f.observador.observe(conteudo); }
  } catch (e) {}  // arquivo de outra pasta na demonstração: fica a altura fixa
}

async function abrirGrupoModulo(i, forcar) {
  const m = moduloPorI(i);
  if (!m || moduloAberto !== i) return;
  const corpo = telaModulo().querySelector(".corpo-modulo");
  if (m.via === "wifi" && !m.senha && !situacaoConfig(i).conhecida && !DEMO) { corpo.innerHTML = formSenha(m); return; }
  if (corpo.querySelector("iframe") && !forcar) return;
  const outros = modulosDoWifi().filter(o => o.tipo === m.tipo && o.i !== m.i);
  corpo.innerHTML = `<iframe class="tela-modulo" title="Ajustes do ${texto(m.nome)}" src="${enderecoTela(m)}"></iframe>
    ${DEMO ? `<p class="ajuda">Demonstração: a tela vem de ${ARQUIVO_DEMO[m.tipo]} (ponha o arquivo na mesma pasta). Na placa, vem da memória do Ninho.</p>` : ""}
    ${outros.length ? `<div class="duas"><div class="campo"><label for="amCopiar${i}">Copiar os ajustes deste para</label><select id="amCopiar${i}">${outros.map(o => `<option value="${o.i}">${texto(o.nome)}</option>`).join("")}</select></div>
      <div class="campo"><span class="rotulo">&nbsp;</span><button type="button" class="btn contorno" data-acao="copiar">Copiar</button></div></div>
      <p class="ajuda">Nome, Wi-Fi, senhas, endereço do Drive e calibração do sensor não são copiados: cada módulo fica com os seus.</p>` : ""}
    <div class="downloads">${m.ip ? `<a class="btn contorno" href="http://${texto(m.ip)}/" target="_blank" rel="noopener">Abrir a página dele</a>` : ""}
      ${m.via === "wifi" ? `<button type="button" class="btn contorno" data-acao="recarregar">Ler de novo do módulo</button>
      <button type="button" class="btn contorno" data-acao="sair">Esquecer a senha</button>` : ""}</div>`;
  const f = corpo.querySelector("iframe");
  f.addEventListener("load", () => ajustarAltura(f));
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
  if (b.dataset.acao === "voltar") return fecharTelaModulo();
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
