/* =====================================================================
   NINHO: Ajustes de cada módulo, pela página do Ninho.
   Cada módulo do Wi-Fi ganha um grupo em Ajustes ("Ajustes do Sabiá do café").
   A senha do módulo é pedida uma vez e fica guardada no Ninho (POST /api/modulo/senha).
   Os ajustes vêm do próprio módulo (GET /api/config pelo Ninho: POST /api/modulo)
   e o formulário é montado a partir deles: serve para o Sabiá, o Sabiá Lite,
   o Bem-te-vi e o João-de-Barro sem copiar a página de cada um.
   Salvar: o Sabiá recebe o documento inteiro por PUT; os outros, por POST.
   ===================================================================== */

// Pede ao módulo i pelo Ninho (o Ninho entra com a senha guardada)
function pedirModulo(i, metodo, caminho, corpo) {
  if (DEMO) return demoModulo(i, metodo, caminho, corpo);
  return api("/api/modulo", corpo === undefined ? {i, metodo, caminho} : {i, metodo, caminho, corpo});
}
const ehSabia = tipo => tipo === "sabia" || tipo === "sabialite";
const lerAjustesModulo = m => pedirModulo(m.i, "GET", "/api/config");
const gravarAjustesModulo = (m, c) => pedirModulo(m.i, ehSabia(m.tipo) ? "PUT" : "POST", "/api/config", c);

// Nomes dos campos (o que não estiver aqui vira um nome a partir da chave)
const ROTULOS = {
  // base comum e João-de-Barro
  nome: "Nome", cultura: "Cultura", profundidade_cm: "Profundidade do sensor (cm)", seco_mV: "Calibração: seco (mV)",
  molhado_mV: "Calibração: molhado (mV)", encharcado: "Encharcado acima de (%)", atencao: "Atenção abaixo de (%)",
  critico: "Crítico abaixo de (%)", intervalo_min: "Ler a cada (min)", tempo_ap_min: "Rede própria ligada por (min)",
  fuso_min: "Fuso (min)", casa_nome: "Wi-Fi da casa", casa_senha: "Senha do Wi-Fi da casa", ap_sempre: "Rede própria sempre ligada",
  ntp: "Hora pela internet", nuvem: "Enviar ao Drive", nuvem_url: "Endereço do Apps Script", nuvem_min: "Enviar a cada (min)",
  janelas: "Faixas com Wi-Fi", inicio_min: "Começa (min do dia)", duracao_min: "Dura (min)",
  // Sabiá
  balancoHidrico: "Balanço hídrico", adiarPorChuva: "Adiar por chuva", chuvaAdiarMm: "Adiar com chuva acima de (mm)",
  programas: "Programas", ativo: "Ligado", inicios: "Inícios (HH:MM)", modo: "Modo (semana, impares, pares, intervalo)",
  dias: "Dias", intervaloDias: "A cada (dias)", inicioIntervalo: "Contar a partir de", minutos: "Minutos por setor",
  ajustePct: "Ajuste (%)", retomada: "Retomar depois de falta de energia", esperaMin: "Esperar (min)", limiteMin: "Limite (min)",
  bomba: "Bomba", usar: "Usar a bomba", atrasoLigarS: "Atraso para ligar (s)", atrasoFecharS: "Atraso para fechar (s)",
  sobreposicaoS: "Sobreposição (s)", pausaEntreSetoresS: "Pausa entre setores (s)", setores: "Setores", tipo: "Tipo",
  duracaoMin: "Duração padrão (min)", kc: "Kc", taxaMmH: "Taxa (mm/h)", eficienciaPct: "Eficiência (%)",
  deficitMinMm: "Déficit mínimo (mm)", tempoMaxMin: "Tempo máximo (min)", janela: "Janela (das, até)", fator: "Fator",
  estacao: "Estação", mmPorBasculada: "mm por basculada", chuvaEfetivaMinMm: "Chuva efetiva mínima (mm)",
  capacidadeSoloMm: "Capacidade do solo (mm)", latitude: "Latitude", longitude: "Longitude", ajusteTempC: "Ajuste da temperatura (°C)",
  climaIntervaloMin: "Clima a cada (min)", previsao: "Previsão do tempo", vento: "Vento", limiteMs: "Limite (m/s)",
  usarRajada: "Usar a rajada", esperaMaxMin: "Espera máxima (min)", esperaExtraMaxMin: "Espera extra máxima (min)",
  chuva: "Chuva", mm: "mm", horas: "Horas", probPct: "Chance mínima (%)", anemometro: "Anemômetro", msPorHz: "m/s por Hz",
  relogio: "Relógio", fuso: "Fuso", rede: "Rede", wifiNome: "Wi-Fi da casa", wifiSenha: "Senha do Wi-Fi da casa",
  apNome: "Nome da rede própria", apSenha: "Senha da rede própria", apSempre: "Rede própria sempre ligada",
  registro: "Registro", drive: "Enviar ao Drive", driveUrl: "Endereço do Apps Script", envioHoras: "Enviar a cada (h)",
  diasNoCartao: "Dias no cartão", display: "Tela", luzSegundos: "Luz da tela (s)", travarComandos: "Travar os comandos da tela",
  seguranca: "Segurança", sessaoMin: "Sessão (min)", novaSenha: "Senha nova"
};
const OCULTOS = new Set(["ap_nome"]);  // só informação, o módulo não grava
const DIAS_SEMANA = ["D", "S", "T", "Q", "Q", "S", "S"];
// O que não se copia de um módulo para outro (cada um tem o seu)
const NAO_COPIAR = {
  sabia: ["rede", "seguranca", "registro.driveUrl", "estacao.latitude", "estacao.longitude"],
  sabialite: ["rede", "seguranca", "registro.driveUrl", "estacao.latitude", "estacao.longitude"],
  joaodebarro: ["nome", "casa_nome", "ap_nome", "nuvem_url", "seco_mV", "molhado_mV"],
  bemtevi: ["nome", "casa_nome", "ap_nome", "nuvem_url"]
};

const rotulo = k => ROTULOS[k] || String(k).replace(/_/g, " ").replace(/([a-z])([A-Z])/g, "$1 $2").replace(/^./, c => c.toUpperCase());
const pegar = (o, caminho) => caminho.split(".").reduce((v, k) => v == null ? undefined : v[k], o);
function por(o, caminho, valor) {
  const ks = caminho.split("."), ultimo = ks.pop();
  const alvo = ks.reduce((v, k) => v[k], o);
  if (valor === undefined) delete alvo[ultimo]; else alvo[ultimo] = valor;
}
const copiaFunda = o => JSON.parse(JSON.stringify(o));

function nomeDoItem(k, item, n) {
  if (k === "programas") return "Programa " + "ABCDEFGH"[n];
  if (k === "setores") return (item && item.nome) || "Setor " + (n + 1);
  if (k === "janelas") return "Faixa " + (n + 1);
  return "Item " + (n + 1);
}

// Um campo simples. data-c = caminho no JSON; data-t = tipo (b, n, s, z = pode ser vazio/null)
function campoSimples(caminho, k, v, rot) {
  const id = "am-" + caminho.replace(/\./g, "-");
  const r = rot == null ? rotulo(k) : rot;
  if (typeof v === "boolean")
    return `<label class="interruptor"><span><b>${texto(r)}</b></span><input type="checkbox" id="${id}" data-c="${caminho}" data-t="b"${v ? " checked" : ""}></label>`;
  const senha = /senha/i.test(k);
  const tipo = typeof v === "number" ? "n" : v == null ? "z" : "s";
  const atributos = tipo === "n" ? `type="number" step="any" inputmode="decimal"` : senha ? `type="password" autocomplete="new-password" placeholder="(manter a atual)"` : `type="text"`;
  return `<div class="campo"><label for="${id}">${texto(r)}</label><input ${atributos} id="${id}" data-c="${caminho}" data-t="${tipo}" value="${senha || v == null ? "" : texto(v)}"></div>`;
}

function montarCampos(o, base) {
  return Object.keys(o).filter(k => !OCULTOS.has(k)).map(k => {
    const v = o[k], caminho = base ? base + "." + k : k;
    if (Array.isArray(v)) {
      if (v.every(x => x === null || typeof x !== "object")) {
        if (k === "dias" && v.length === 7)
          return `<div class="campo"><span class="rotulo">${rotulo(k)}</span><div class="dias">${v.map((x, n) =>
            `<label><input type="checkbox" data-c="${caminho}.${n}" data-t="d"${x ? " checked" : ""}>${DIAS_SEMANA[n]}</label>`).join("")}</div></div>`;
        return `<div class="campo"><span class="rotulo">${rotulo(k)}</span><div class="vetor">${v.map((x, n) =>
          campoSimples(caminho + "." + n, k, x, k === "minutos" ? String(n + 1) : "")).join("")}</div></div>`;
      }
      return `<div class="subgrupo"><p class="titulo-secao">${rotulo(k)}</p>${v.map((item, n) =>
        `<details class="item-ajuste"><summary>${texto(nomeDoItem(k, item, n))}</summary><div class="campos">${montarCampos(item, caminho + "." + n)}</div></details>`).join("")}</div>`;
    }
    if (v && typeof v === "object") return `<details class="item-ajuste"><summary>${rotulo(k)}</summary><div class="campos">${montarCampos(v, caminho)}</div></details>`;
    return campoSimples(caminho, k, v);
  }).join("");
}

function lerCampos(caixa, original) {
  const c = copiaFunda(original);
  caixa.querySelectorAll("[data-c]").forEach(el => {
    const t = el.dataset.t, s = el.value.trim();
    let v;
    if (t === "b") v = el.checked;
    else if (t === "d") v = el.checked ? 1 : 0;
    else if (t === "n") v = s === "" ? pegar(original, el.dataset.c) : Number(s.replace(",", "."));
    else if (t === "z") v = s === "" ? null : isNaN(Number(s.replace(",", "."))) ? s : Number(s.replace(",", "."));
    else v = s;
    por(c, el.dataset.c, v);
  });
  return c;
}

/* --------------------------- grupos na página --------------------------- */
const ajustesCarregados = {};  // i -> config original do módulo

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

async function abrirGrupoModulo(i, forcar) {
  const m = moduloPorI(i);
  const d = $("ajustesDosModulos").querySelector(`details[data-i="${i}"]`);
  if (!m || !d) return;
  const corpo = d.querySelector(".corpo-modulo");
  if (!m.senha) { corpo.innerHTML = formSenha(m); return; }
  if (ajustesCarregados[i] && !forcar) return;
  corpo.innerHTML = `<p class="suave">Lendo os ajustes do ${texto(m.nome)}…</p>`;
  try {
    const c = await lerAjustesModulo(m);
    ajustesCarregados[i] = c;
    const outros = modulosDoWifi().filter(o => o.tipo === m.tipo && o.i !== m.i);
    corpo.innerHTML = `<div class="editor-modulo">${montarCampos(c, "")}</div>
      <div class="downloads">
        <button type="button" class="btn" data-acao="salvar">Salvar no ${texto(m.nome)}</button>
        <button type="button" class="btn contorno" data-acao="recarregar">Ler de novo</button>
      </div>
      ${outros.length ? `<div class="duas"><div class="campo"><label for="amCopiar${i}">Copiar estes ajustes para</label><select id="amCopiar${i}">${outros.map(o => `<option value="${o.i}">${texto(o.nome)}</option>`).join("")}</select></div>
        <div class="campo"><span class="rotulo">&nbsp;</span><button type="button" class="btn contorno" data-acao="copiar">Copiar</button></div></div>
        <p class="ajuda">Nome, Wi-Fi, senhas, endereço do Drive e calibração do sensor não são copiados: cada módulo fica com os seus.</p>` : ""}
      <div class="downloads">${m.ip ? `<a class="btn contorno" href="http://${texto(m.ip)}/" target="_blank" rel="noopener">Abrir a página dele</a>` : ""}
        <button type="button" class="btn contorno" data-acao="sair">Esquecer a senha</button></div>`;
  } catch (e) {
    corpo.innerHTML = /senha/.test(e.message) ? formSenha(m, e.message) : `<div class="aviso erro">${texto(e.message)}</div><button type="button" class="btn contorno" data-acao="recarregar">Tentar de novo</button>`;
  }
}

async function copiarAjustes(origem, destinoI) {
  const destino = moduloPorI(destinoI);
  if (!destino) return;
  const caixa = $("ajustesDosModulos").querySelector(`details[data-i="${origem.i}"] .editor-modulo`);
  const novo = lerCampos(caixa, ajustesCarregados[origem.i]);
  const dele = await lerAjustesModulo(destino);
  for (const caminho of NAO_COPIAR[origem.tipo] || []) {
    const v = pegar(dele, caminho);
    try { por(novo, caminho, v === undefined ? undefined : copiaFunda(v)); } catch (e) {}
  }
  await gravarAjustesModulo(destino, novo);
  delete ajustesCarregados[destinoI];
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
    } else if (acao === "salvar") {
      const c = lerCampos(d.querySelector(".editor-modulo"), ajustesCarregados[i]);
      await gravarAjustesModulo(m, c);
      toast("Ajustes salvos no " + m.nome + ".");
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
      m.senha = false; delete ajustesCarregados[i];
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
