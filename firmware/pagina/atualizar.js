/* Ajustes › Atualizar todos: o Ninho baixa o firmware de cada módulo do GitHub e manda, um por vez.
   POST /api/atualizar-todos {modulos: [i...], ninho}; GET /api/atualizacoes -> {ocupado, itens: [{i, nome, estado, pct, erro}]}.
   A data da versão no GitHub é lida aqui pelo navegador (api.github.com), só para mostrar. */
const REPOS_FIRMWARE = {
  ninho: ["ninho", "firmware-mais-recente", "ninho-esp32s3-app.bin"],
  sabia: ["sabia", null, "firmware.bin"],
  sabialite: ["sabia-lite", null, "firmware.bin"],
  bemtevi: ["bem-te-vi", "firmware-mais-recente", "bem-te-vi-esp32s3-app.bin"],
  joaodebarro: ["joao-de-barro", "firmware-mais-recente", "joao-de-barro-esp32c6-app.bin"]
};
const ESTADOS_ATUALIZACAO = {"na fila": "na fila", baixando: "baixando do GitHub…", enviando: "enviando", esperando: "reiniciando…", pronto: "pronto ✓", erro: "não foi", pulado: "pulado"};
const versaoGithub = {};
let andamentoAtualizacao = null, vigiaAtualizacao = null;

async function lerVersoesGithub() {
  for (const tipo in REPOS_FIRMWARE) {
    if (versaoGithub[tipo] !== undefined || DEMO) continue;
    versaoGithub[tipo] = null;
    const [repo, tag, arquivo] = REPOS_FIRMWARE[tipo];
    try {
      const r = await fetch(`https://api.github.com/repos/jordan-malovini/${repo}/releases/${tag ? "tags/" + tag : "latest"}`);
      const rel = await r.json();
      const a = (rel.assets || []).find(x => x.name === arquivo);
      if (a) versaoGithub[tipo] = a.updated_at;
    } catch (e) {}
  }
  desenharAtualizar();
}

function versaoDe(m) { return m.e && m.e.versao ? String(m.e.versao) : ""; }

function desenharAtualizar() {
  const lista = $("listaAtualizar");
  if (!lista) return;
  const itens = (andamentoAtualizacao && andamentoAtualizacao.itens) || [];
  const andamento = i => itens.find(x => x.i === i);
  const linha = (i, nome, tipo, versao, motivo) => {
    const a = andamento(i), gh = versaoGithub[tipo];
    const situacao = a ? `${ESTADOS_ATUALIZACAO[a.estado] || a.estado}${a.estado === "enviando" ? " " + a.pct + "%" : ""}${a.erro ? " · " + texto(a.erro) : ""}` : motivo || "";
    return `<label class="item" style="cursor:pointer"><span><input type="checkbox" data-atualizar="${i}"${motivo ? " disabled" : ""} style="margin-right:8px">
      <b>${texto(nome)}</b> <span class="suave pequeno">${versao ? "versão " + texto(versao) : ""}${gh ? " · no GitHub: " + new Date(gh).toLocaleString("pt-BR", {day: "numeric", month: "numeric", hour: "2-digit", minute: "2-digit"}) : ""}</span></span>
      <span class="pequeno ${a && a.estado === "erro" ? "erro-texto" : "suave"}">${situacao}</span></label>`;
  };
  const marcados = new Set([...lista.querySelectorAll("[data-atualizar]:checked")].map(c => c.dataset.atualizar));
  let html = "";
  for (const m of ((app.estado && app.estado.todos) || []).filter(m => m.via === "wifi")) {
    const motivo = !REPOS_FIRMWARE[m.tipo] ? "sem firmware no GitHub" : !m.no_ar ? "fora do ar" : !m.senha ? "guarde a senha dele" : "";
    html += linha(m.i, m.nome, m.tipo, versaoDe(m), motivo);
  }
  html += linha(-1, "Ninho", "ninho", app.estado && app.estado.versao, "");  // o Ninho fica por último
  lista.innerHTML = html;
  lista.querySelectorAll("[data-atualizar]").forEach(c => { if (marcados.has(c.dataset.atualizar) && !c.disabled) c.checked = true; });
  const ocupado = !!(andamentoAtualizacao && andamentoAtualizacao.ocupado);
  $("btnAtualizarTodos").disabled = ocupado;
  $("btnAtualizarTodos").textContent = ocupado ? "Atualizando…" : "Atualizar os escolhidos";
}

async function acompanharAtualizacao() {
  try { andamentoAtualizacao = DEMO ? demoAndamento() : await api("/api/atualizacoes"); } catch (e) {}
  desenharAtualizar();
  clearTimeout(vigiaAtualizacao);
  if (andamentoAtualizacao && andamentoAtualizacao.ocupado) vigiaAtualizacao = setTimeout(acompanharAtualizacao, 2000);
}

if ($("grupoAtualizar")) {
  $("grupoAtualizar").addEventListener("toggle", () => { if ($("grupoAtualizar").open) { lerVersoesGithub(); acompanharAtualizacao(); } });
  $("btnAtualizarTodos").onclick = () => {
    const escolhidos = [...$$("#listaAtualizar [data-atualizar]:checked")].map(c => Number(c.dataset.atualizar));
    if (!escolhidos.length) return toast("Marque quem atualizar.");
    const modulos = escolhidos.filter(i => i >= 0), ninho = escolhidos.includes(-1);
    confirmar("Atualizar " + escolhidos.length + (escolhidos.length > 1 ? " placas?" : " placa?"),
      "Um por vez, com a versão mais nova do GitHub. Leva uns 2 minutos cada. Deixe esta página aberta para acompanhar." + (ninho ? " O Ninho reinicia no fim." : ""),
      "Atualizar", async () => {
        try {
          if (DEMO) demoComecar(modulos, ninho); else await api("/api/atualizar-todos", {modulos, ninho});
          toast("Começou."); acompanharAtualizacao();
        } catch (e) { toast(e.message); }
      });
  };
}

/* modo demonstração: finge o andamento */
let demoFila = null;
function demoComecar(modulos, ninho) { demoFila = {inicio: Date.now(), itens: modulos.concat(ninho ? [-1] : [])}; }
function demoAndamento() {
  if (!demoFila) return {ocupado: false, itens: []};
  const passou = (Date.now() - demoFila.inicio) / 1000;
  const itens = demoFila.itens.map((i, k) => {
    const t = passou - k * 12, m = ((app.estado && app.estado.todos) || []).find(x => x.i === i);
    return {i, nome: i < 0 ? "Ninho" : m ? m.nome : "?", estado: t < 0 ? "na fila" : t < 2 ? "baixando" : t < 10 ? "enviando" : t < 12 ? "esperando" : "pronto",
      pct: Math.max(0, Math.min(100, Math.round((t - 2) * 12.5)))};
  });
  return {ocupado: itens.some(x => x.estado !== "pronto"), itens};
}
