/* Guia REGA do Ninho: um cartão por controlador.
   - Sabiá e Sabiá Lite no Wi-Fi: e.regas (modulo.js), comandos pelo Ninho em POST /api/comando do módulo
     (ligar, parar, pular, pararTudo, programa, chuva, retomar, cancelarRetomada: docs/api.md do Sabiá).
   - Sabiá Lite só no rádio: e.regaRadio, ordens curtas por POST /api/rega/radio (o Ninho manda pelo ESP-NOW).
   Os nomes dos setores vêm do /api/config de cada Sabiá (lido uma vez). */
(() => {
  const minutos = {};       // minutos escolhidos em cada cartão
  const lendoNomes = {};    // i -> hora da última tentativa
  const caixa = $("regaControladores");

  async function lerNomes(m) {
    if (setoresDoSabia[m.i] || Date.now() - (lendoNomes[m.i] || 0) < 60000) return;
    lendoNomes[m.i] = Date.now();
    try {
      const c = await pedirModulo(m.i, "GET", "/api/config");
      if (c && Array.isArray(c.setores)) { setoresDoSabia[m.i] = c.setores.map(s => ({nome: s.nome, ativo: s.ativo, duracaoMin: s.duracaoMin})); atualizar(); }
    } catch (e) {}
  }

  function situacao(r) {
    const ligado = r.setores.find(s => s.ligado);
    if (ligado) return `Regando <b>${texto(ligado.nome)}</b> · faltam ${Math.ceil(ligado.restante_s / 60)} min${r.fase && r.fase !== "regando" ? " (" + texto(r.fase) + ")" : ""}`;
    if (r.retomada) return `Faltou energia: retoma em ${Math.ceil((r.retomada.faltamS || 0) / 60)} min`;
    if (r.pausa_chuva_dias) return `Pausa por chuva: ${r.pausa_chuva_dias} ${r.pausa_chuva_dias > 1 ? "dias" : "dia"}`;
    if (r.adiando_chuva) return "Choveu: as regas automáticas estão sendo puladas";
    return "Parado" + (r.proxima ? ` · próxima rega: ${texto(r.proxima)}` : "");
  }

  function cartao(r, chave, nome, sabia) {
    const setores = r.setores.filter(s => s.ativo !== false);
    const min = minutos[chave] || 10;
    return `<div class="cartao" data-chave="${chave}">
      <div class="linha" style="margin-bottom:6px"><h3 class="titulo-secao">${texto(nome)}</h3><span class="chip${r.bomba ? "" : " alerta"}">Bomba ${r.bomba ? "ligada" : "desligada"}</span></div>
      <p style="margin:0 0 10px">${situacao(r)}</p>
      <div class="lista">${setores.map(s => `<div class="item">
        <span><b>${s.n}</b> · ${texto(s.nome)}${s.saldo_pct != null ? ` <span class="suave pequeno">· solo ${num(s.saldo_pct)}%</span>` : ""}</span>
        <span class="acoes-item"><span class="${s.ligado ? "" : "suave"} pequeno" style="align-self:center">${s.ligado ? "regando" : (r.fila || []).includes(s.n) ? "na fila" : "parado"}</span>
          ${s.ligado || (r.fila || []).includes(s.n) ? `<button type="button" class="btn contorno" data-acao="parar" data-setor="${s.n}">Parar</button>`
            : `<button type="button" class="btn contorno" data-acao="ligar" data-setor="${s.n}">Ligar</button>`}</span></div>`).join("")}</div>
      <div class="campos" style="margin-top:12px">
        <div class="duas">
          <div class="campo"><label>Tempo ao ligar</label><div class="unidade"><input type="number" min="1" max="240" value="${min}" data-minutos inputmode="numeric"><span>min</span></div></div>
          <div class="campo"><label>Pausa por chuva</label><select data-dias>${[0, 1, 2, 3, 5, 7].map(d => `<option value="${d}"${d === (r.pausa_chuva_dias || 0) ? " selected" : ""}>${d ? d + (d > 1 ? " dias" : " dia") : "sem pausa"}</option>`).join("")}</select></div>
        </div>
        <div class="downloads">
          ${sabia ? `<button type="button" class="btn contorno" data-acao="pular">Pular setor</button>` : ""}
          ${[0, 1, 2].map(p => `<button type="button" class="btn contorno" data-acao="programa" data-programa="${p}">Rodar programa ${"ABC"[p]}</button>`).join("")}
          ${r.retomada ? `<button type="button" class="btn" data-acao="retomar">Retomar agora</button><button type="button" class="btn contorno" data-acao="cancelarRetomada">Não retomar</button>` : ""}
          <button type="button" class="btn perigo" data-acao="pararTudo">Parar tudo</button>
        </div>
        ${sabia ? "" : `<p class="ajuda">Pelo rádio: a ordem vale por 2 minutos. Confira aqui se o Sabiá Lite obedeceu.</p>`}
      </div>
    </div>`;
  }

  registrarGuia("rega", {
    estado(e) {
      if (caixa.contains(document.activeElement) && document.activeElement.tagName !== "BUTTON") return;  // a pessoa está escolhendo
      const regas = e.regas || [];
      regas.forEach(r => lerNomes(r.modulo));
      let html = regas.map(r => cartao(r, "w" + r.modulo.i, r.modulo.nome, true)).join("");
      if (e.regaRadio) html += cartao(e.regaRadio, "r" + e.regaRadio.id, "Sabiá Lite " + e.regaRadio.id + " (rádio)", false);
      caixa.innerHTML = html || `<div class="cartao"><p class="suave">Nenhum controlador de rega ainda.</p></div>`;
    }
  });

  caixa.addEventListener("input", ev => {
    const c = ev.target.closest("[data-chave]");
    if (c && ev.target.dataset.minutos !== undefined) minutos[c.dataset.chave] = Number(ev.target.value);
  });
  caixa.addEventListener("change", ev => {
    if (ev.target.dataset.dias === undefined) return;
    const c = ev.target.closest("[data-chave]");
    mandar(c.dataset.chave, {acao: "chuva", dias: Number(ev.target.value)}, Number(ev.target.value) ? "Pausa por chuva ligada." : "Pausa por chuva cancelada.");
  });
  caixa.addEventListener("click", ev => {
    const b = ev.target.closest("button[data-acao]");
    if (!b) return;
    const chave = b.closest("[data-chave]").dataset.chave, acao = b.dataset.acao;
    const corpo = {acao};
    if (b.dataset.setor) corpo.setor = Number(b.dataset.setor);
    if (b.dataset.programa) corpo.programa = Number(b.dataset.programa);
    if (acao === "ligar") corpo.minutos = minutos[chave] || 10;
    const ok = {ligar: "Setor " + corpo.setor + " na fila.", parar: "Setor parado.", pular: "Pulou para o próximo.", programa: "Programa na fila.",
      retomar: "Retomando a rega.", cancelarRetomada: "A rega não será retomada.", pararTudo: "Rega parada."}[acao];
    if (acao === "pararTudo") confirmar("Parar toda a rega?", "Os setores e a bomba desligam e a fila é apagada.", "Parar", () => mandar(chave, corpo, ok));
    else if (acao === "programa") confirmar("Rodar o programa " + "ABC"[corpo.programa] + " agora?", "Os setores do programa entram na fila com os tempos dele.", "Rodar", () => mandar(chave, corpo, ok));
    else mandar(chave, corpo, ok);
  });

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
