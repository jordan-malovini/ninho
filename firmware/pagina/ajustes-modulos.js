/* =====================================================================
   NINHO: Ajustes de cada módulo, pela página do Ninho.
   Cada módulo do Wi-Fi ganha um grupo em Ajustes ("Ajustes do Sabiá do café"). A senha do
   módulo é pedida uma vez e fica guardada no Ninho (POST /api/modulo/senha). Com ela, o grupo
   mostra a TELA DE AJUSTES DO PRÓPRIO MÓDULO, a mesma da página dele, embutida: o Ninho busca
   a página em /m/<n>/?embutido e repassa cada pedido ao módulo com a senha dele (acesso.cpp).
   Assim não existe uma segunda cópia dos formulários para ficar diferente.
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

function modulosDoWifi() { return ((app.estado && app.estado.todos) || []).filter(m => m.via === "wifi"); }
function moduloPorI(i) { return modulosDoWifi().find(m => m.i === i); }

function desenharGruposModulos() {
  const caixa = $("ajustesDosModulos");
  if (!caixa) return;
  const ms = modulosDoWifi();
  // tira os que sumiram
  caixa.querySelectorAll("details[data-i]").forEach(d => { if (!ms.some(m => m.i === Number(d.dataset.i))) d.remove(); });
  for (const m of ms) {
    let d = caixa.querySelector(`details[data-i="${m.i}"]`);
    const tipo = (TIPOS_MODULO[m.tipo] || {nome: "módulo"}).nome;
    if (!d) {
      d = document.createElement("details");
      d.className = "grupo";
      d.dataset.i = m.i;
      d.innerHTML = `<summary><span></span></summary><div class="campos corpo-modulo"></div>`;
      d.addEventListener("toggle", () => { if (d.open) abrirGrupoModulo(m.i); });
      caixa.appendChild(d);
    }
    d.querySelector("summary span").innerHTML = `${texto(m.nome)}<small>ajustes do ${tipo}${m.no_ar ? "" : " · fora do ar"}</small>`;
    d.dataset.senha = m.senha ? "1" : "";
  }
}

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
  const d = $("ajustesDosModulos").querySelector(`details[data-i="${i}"]`);
  if (!m || !d) return;
  const corpo = d.querySelector(".corpo-modulo");
  if (!m.senha) { corpo.innerHTML = formSenha(m); return; }
  if (corpo.querySelector("iframe") && !forcar) return;
  const outros = modulosDoWifi().filter(o => o.tipo === m.tipo && o.i !== m.i);
  corpo.innerHTML = `<iframe class="tela-modulo" title="Ajustes do ${texto(m.nome)}" src="${enderecoTela(m)}"></iframe>
    ${DEMO ? `<p class="ajuda">Demonstração: a tela vem de ${ARQUIVO_DEMO[m.tipo]} (ponha o arquivo na mesma pasta). Na placa, vem do próprio módulo, pelo Ninho.</p>` : ""}
    ${outros.length ? `<div class="duas"><div class="campo"><label for="amCopiar${i}">Copiar os ajustes deste para</label><select id="amCopiar${i}">${outros.map(o => `<option value="${o.i}">${texto(o.nome)}</option>`).join("")}</select></div>
      <div class="campo"><span class="rotulo">&nbsp;</span><button type="button" class="btn contorno" data-acao="copiar">Copiar</button></div></div>
      <p class="ajuda">Nome, Wi-Fi, senhas, endereço do Drive e calibração do sensor não são copiados: cada módulo fica com os seus.</p>` : ""}
    <div class="downloads">${m.ip ? `<a class="btn contorno" href="http://${texto(m.ip)}/" target="_blank" rel="noopener">Abrir a página dele</a>` : ""}
      <button type="button" class="btn contorno" data-acao="recarregar">Ler de novo</button>
      <button type="button" class="btn contorno" data-acao="sair">Esquecer a senha</button></div>`;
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
  const outro = $("ajustesDosModulos").querySelector(`details[data-i="${destinoI}"]`);
  if (outro && outro.open) abrirGrupoModulo(destinoI, true);  // mostra os ajustes novos
}

if ($("ajustesDosModulos")) $("ajustesDosModulos").addEventListener("click", async ev => {
  const b = ev.target.closest("button[data-acao]");
  if (!b) return;
  const d = b.closest("details[data-i]"), i = Number(d.dataset.i), m = moduloPorI(i);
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
});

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
