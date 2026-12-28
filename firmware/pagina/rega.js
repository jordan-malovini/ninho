/* Guia REGA do Ninho: um bloco por controlador, no MESMO desenho do Painel do Sabiá Lite
   (destaque do setor regando, fila, cartões dos setores e "Iniciar programa"), sem os
   números do clima. Os dados continuam vindo de cada Sabiá.
   - Sabiá e Sabiá Lite no Wi-Fi: o /api/estado do próprio módulo (m.e), comandos pelo Ninho em
     POST /api/comando do módulo (ligar, parar, pular, pararTudo, programa, chuva, retomar,
     cancelarRetomada: docs/api.md do Sabiá).
   - Sabiá Lite só no rádio: e.regaRadio, ordens curtas por POST /api/rega/radio (ESP-NOW).
   Nome, tipo e tempo de cada setor vêm do /api/config de cada Sabiá (lido uma vez por minuto, no máximo). */
(() => {
  const lendoNomes = {};  // i -> hora da última tentativa
  const caixa = $("regaControladores");
  const FASES = {abrindo: "Abrindo a válvula", regando: "Regando agora", fechando: "Fechando a válvula", pausa: "Pausa entre setores"};
  const LETRAS = "ABC";
  const minutos = s => Math.max(0, Math.ceil((s || 0) / 60));
  let alvo = null;  // {chave, setor} do diálogo Ligar, ou {chave} do diálogo Programa

  async function lerNomes(m) {
    if (setoresDoSabia[m.i] || Date.now() - (lendoNomes[m.i] || 0) < 60000) return;
    lendoNomes[m.i] = Date.now();
    try {
      const c = await pedirModulo(m.i, "GET", "/api/config");
      if (c && Array.isArray(c.setores)) {
        setoresDoSabia[m.i] = c.setores.map(s => ({nome: s.nome, ativo: s.ativo, duracaoMin: s.duracaoMin, tipo: s.tipo}));
        atualizar();
      }
    } catch (e) {}
  }

  // Tudo no formato do /api/estado do Sabiá, para desenhar igual. O rádio manda menos coisa.
  function doWifi(m) {
    const x = m.wifi ? m.e : semRega(m.e), cfg = setoresDoSabia[m.i] || [];
    return {chave: "w" + m.i, nome: m.nome, wifi: true, semNoticia: m.wifi ? null : m.wifi_ha, atual: x.atual || null, fila: x.fila || [], proximaRega: x.proximaRega || null,
      retomada: x.retomada || null, pausaChuvaDias: x.pausaChuvaDias || 0, adiandoPorChuva: !!x.adiandoPorChuva,
      setores: (x.setores || []).map((s, k) => ({n: k + 1, nome: (cfg[k] && cfg[k].nome) || "Setor " + (k + 1), tipo: cfg[k] && cfg[k].tipo,
        ativo: !(cfg[k] && cfg[k].ativo === false), duracaoMin: cfg[k] ? cfg[k].duracaoMin : 10, proxima: s.proxima, adiadoAte: s.adiadoAte}))};
  }
  function doRadio(r) {
    const ligado = r.setores.find(s => s.ligado);
    return {chave: "r" + r.id, nome: (r.nome || "Sabiá Lite " + r.id) + " (rádio)", wifi: false, semNoticia: r.recente ? null : r.idade_s,
      pausaChuvaDias: r.pausa_chuva_dias || 0,
      atual: ligado ? {setor: ligado.n, fase: "regando", restanteS: ligado.restante_s, duracaoS: 0, bomba: r.bomba} : null,
      fila: (r.fila || []).map(n => ({setor: n})), proximaRega: null, retomada: null,
      setores: r.setores.map(s => ({n: s.n, nome: s.nome, ativo: true, duracaoMin: 10}))};
  }

  const nomeSetor = (c, n) => (c.setores[n - 1] || {}).nome || "Setor " + n;
  const tipoSetor = (c, n) => ({aspersao: "Aspersão", gotejo: "Gotejo"})[(c.setores[n - 1] || {}).tipo] || "";

  function destaque(c) {
    if (c.semNoticia != null) return `<section class="destaque parado"><div class="info"><p class="suave pequeno">Sem notícia deste controlador</p>
      <p class="grande">Última ${ha(c.semNoticia)}</p>
      <p class="suave pequeno" style="margin-top:4px">A rega de agora não aparece até ele responder de novo.</p></div></section>`;
    const a = c.atual;
    if (!a) {
      const r = c.retomada;
      if (r) {
        const mm = Math.floor(r.faltamS / 60), ss = String(r.faltamS % 60).padStart(2, "0");
        return `<section class="destaque parado"><div class="info"><p class="suave pequeno">A energia voltou</p>
          <p class="grande">Retomando ${texto(nomeSetor(c, r.setor))}${r.setores > 1 ? ` e mais ${r.setores - 1}` : ""} em ${mm}:${ss}</p>
          <div class="acoes" style="margin-top:10px"><button type="button" class="btn" data-acao="retomar">Retomar agora</button>
          <button type="button" class="btn contorno" data-acao="cancelarRetomada">Cancelar</button></div></div></section>`;
      }
      const p = c.proximaRega;
      return `<section class="destaque parado"><div class="info"><p class="suave pequeno">Nada regando</p>
        <p class="grande">${p ? `Próxima: programa ${texto(p.programa)}, ${texto(p.quando)} às ${texto(p.hora)}` : c.wifi ? "Nenhuma rega agendada" : "Parado"}</p>
        ${c.pausaChuvaDias ? `<p class="suave pequeno" style="margin-top:4px">Regas em pausa por chuva: ${c.pausaChuvaDias} ${c.pausaChuvaDias === 1 ? "dia" : "dias"}</p>` : ""}
        ${c.adiandoPorChuva ? `<p class="suave pequeno" style="margin-top:4px">Choveu: as regas automáticas estão adiadas</p>` : ""}</div></section>`;
    }
    const feito = a.duracaoS ? Math.round(100 * (a.duracaoS - a.restanteS) / a.duracaoS) : 0;
    const fila = c.fila.length
      ? `<div class="fila"><span>A seguir:</span>${c.fila.map(p => `<span class="item">${texto(nomeSetor(c, p.setor))}${p.duracaoS ? " · " + minutos(p.duracaoS) + " min" : ""}
          <button type="button" aria-label="Tirar da fila" data-acao="parar" data-setor="${p.setor}">×</button></span>`).join("")}</div>`
      : `<div class="fila"><span style="opacity:.8">Fila vazia</span></div>`;
    return `<section class="destaque">
      <div class="info">
        <p class="pequeno">${FASES[a.fase] || texto(a.fase)}</p>
        <p class="grande" style="margin:2px 0 8px">${texto(nomeSetor(c, a.setor))}${tipoSetor(c, a.setor) ? " · " + tipoSetor(c, a.setor) : ""}</p>
        ${a.duracaoS ? `<div class="barra"><div style="width:${feito}%"></div></div>` : ""}
        <div class="linha" style="margin-top:8px;gap:8px;flex-wrap:wrap">
          <p style="font-size:13px;margin:0">Faltam ${minutos(a.restanteS)} min${a.duracaoS ? ` de ${minutos(a.duracaoS)} min` : ""}</p>
          <span class="bomba${a.bomba ? "" : " desligada"}"><span class="ponto"></span>Bomba ${a.bomba ? "ligada" : "desligada"}</span>
        </div>
      </div>
      <div class="acoes">
        ${c.wifi ? `<button type="button" class="btn claro" data-acao="pular">Pular setor</button>` : ""}
        <button type="button" class="btn contorno-branco" data-acao="pararTudo">Parar tudo</button>
      </div>
      ${fila}
    </section>`;
  }

  function setores(c) {
    const ocupado = !!c.atual;
    return c.setores.map(s => {
      const regando = c.atual && c.atual.setor === s.n, naFila = c.fila.some(p => p.setor === s.n);
      let situacao = s.adiadoAte ? `Rega adiada por chuva até ${texto(s.adiadoAte)}` : s.proxima ? `Próxima: ${texto(s.proxima)}` : "";  // o Sabiá não manda a próxima de cada setor: sem ela, nada
      if (!s.ativo) situacao = "Desativado";
      if (naFila) situacao = "Na fila";
      if (regando) situacao = `${FASES[c.atual.fase] || "Regando"} · faltam ${minutos(c.atual.restanteS)} min`;
      const botao = regando || naFila
        ? `<button type="button" class="btn contorno" data-acao="parar" data-setor="${s.n}">${regando ? "Parar" : "Tirar"}</button>`
        : `<button type="button" class="btn" data-acao="ligar" data-setor="${s.n}" ${s.ativo ? "" : "disabled"}>${ocupado ? "Pôr na fila" : "Ligar"}</button>`;
      return `<div class="cartao setor${regando ? " regando" : ""}${s.ativo ? "" : " inativo"}">
        <div class="corpo"><p class="nome">${texto(s.nome)}${s.tipo ? " · " + (s.tipo === "aspersao" ? "Aspersão" : "Gotejo") : ""}</p>
        <p class="situacao">${situacao || "&nbsp;"}</p></div>${botao}</div>`;
    }).join("");
  }

  function bloco(c) {
    return `<div class="controlador" data-chave="${c.chave}">
      <h2 class="titulo-secao" style="font-size:18px">${texto(c.nome)}</h2>
      ${destaque(c)}
      <div class="linha"><h3 class="titulo-secao">Setores</h3>
        <button type="button" class="btn contorno pequeno-btn" data-acao="abrirPrograma">Iniciar programa</button></div>
      <div class="setores">${setores(c)}</div>
      <div class="cartao pausa-chuva">
        <div><b>Pausa por chuva</b><p class="suave pequeno" style="margin:2px 0 0">${c.pausaChuvaDias ? `Em pausa: ${c.pausaChuvaDias} ${c.pausaChuvaDias === 1 ? "dia" : "dias"}. Para cancelar, ponha 0.` : "A agenda não roda pelos dias escolhidos (de 0 a 14)."}</p></div>
        <div class="campo"><div class="unidade"><input type="number" min="0" max="14" step="1" value="${c.pausaChuvaDias || ""}" placeholder="0" data-dias inputmode="numeric" aria-label="Dias de pausa"><span>dias</span></div></div>
        <button type="button" class="btn contorno" data-acao="chuva">${c.pausaChuvaDias ? "Mudar" : "Pausar"}</button>
      </div>
    </div>`;
  }

  let controladores = [];
  registrarGuia("rega", {
    estado(e) {
      if (caixa.contains(document.activeElement) && document.activeElement.tagName === "INPUT") return;  // a pessoa está digitando
      const doWifiLista = (e.todos || []).filter(m => (m.tipo === "sabia" || m.tipo === "sabialite") && m.e && m.e.setores);
      doWifiLista.forEach(lerNomes);
      controladores = doWifiLista.filter(m => !m.regaRadio).map(doWifi);
      if (e.regaRadio) controladores.push(doRadio(e.regaRadio));
      caixa.innerHTML = controladores.map(bloco).join("") || `<div class="cartao"><p class="suave">Nenhum controlador de rega ainda.</p></div>`;
    }
  });

  caixa.addEventListener("click", ev => {
    const b = ev.target.closest("button[data-acao]");
    if (!b) return;
    const caixaC = b.closest("[data-chave]"), chave = caixaC.dataset.chave, acao = b.dataset.acao;
    const c = controladores.find(x => x.chave === chave);
    const setor = Number(b.dataset.setor);
    if (acao === "ligar") {
      alvo = {chave, setor};
      const s = c.setores[setor - 1];
      $("dlgRegaLigarTitulo").textContent = (c.atual ? "Pôr na fila: " : "Ligar: ") + s.nome;
      $("dlgRegaLigarInfo").textContent = c.atual ? "Outro setor está regando. Este entra no fim da fila." : c.nome;
      $("regaMinutos").value = s.duracaoMin || 10;
      $("regaLigarOk").textContent = c.atual ? "Pôr na fila" : "Ligar";
      return $("dlgRegaLigar").showModal();
    }
    if (acao === "abrirPrograma") {
      alvo = {chave};
      $("regaProgramas").innerHTML = [0, 1, 2].map(p => `<button type="button" class="btn contorno" data-programa="${p}">Programa ${LETRAS[p]}</button>`).join("");
      return $("dlgRegaPrograma").showModal();
    }
    if (acao === "chuva") {
      const dias = Number(caixaC.querySelector("[data-dias]").value || 0);
      if (!Number.isInteger(dias) || dias < 0 || dias > 14) return toast("A pausa vai de 0 a 14 dias.");
      return mandar(chave, {acao: "chuva", dias}, dias ? `Regas em pausa por ${dias} ${dias === 1 ? "dia" : "dias"}.` : "Pausa por chuva cancelada.");
    }
    const corpo = {acao};
    if (setor) corpo.setor = setor;
    const ok = {parar: "Setor parado.", pular: "Pulou para o próximo.", retomar: "Retomando a rega.", cancelarRetomada: "A rega não será retomada.", pararTudo: "Rega parada."}[acao];
    if (acao === "pararTudo") confirmar("Parar toda a rega?", "Os setores e a bomba desligam e a fila é apagada.", "Parar", () => mandar(chave, corpo, ok));
    else mandar(chave, corpo, ok);
  });

  $("regaLigarOk").onclick = () => {
    const min = Number($("regaMinutos").value);
    if (!(min >= 1 && min <= 240)) return toast("O tempo vai de 1 a 240 min.");
    $("dlgRegaLigar").close();
    mandar(alvo.chave, {acao: "ligar", setor: alvo.setor, minutos: Math.round(min)}, "Setor " + alvo.setor + " na fila.");
  };
  $("regaProgramas").addEventListener("click", ev => {
    const b = ev.target.closest("[data-programa]");
    if (!b) return;
    $("dlgRegaPrograma").close();
    mandar(alvo.chave, {acao: "programa", programa: Number(b.dataset.programa)}, "Programa " + LETRAS[b.dataset.programa] + " na fila.");
  });
  for (const d of [$("dlgRegaLigar"), $("dlgRegaPrograma")])
    d.addEventListener("click", ev => { if (ev.target.hasAttribute("data-fechar")) d.close(); });

  async function mandar(chave, corpo, ok) {
    if (!token) return toast("Entre em Ajustes com a senha do Ninho primeiro.");
    try {
      if (chave[0] === "w") await pedirModulo(Number(chave.slice(1)), "POST", "/api/comando", corpo);
      else await api("/api/rega/radio", Object.assign({id: Number(chave.slice(1))}, corpo));
      toast(ok || "Pedido enviado.");
      setTimeout(atualizar, 1500);
    } catch (e) {
      toast(/senha/.test(e.message) ? "Guarde a senha deste módulo em Ajustes primeiro." : e.message);
    }
  }
})();
