/* Painel do Ninho: um número por área e a lista de módulos que o Ninho ouve.
   /api/estado traz "modulos": [{id, tipo, nome, no_ar, visto}] além de solo, clima e rega. */
(() => {
  const TIPOS = {solo: "João-de-Barro", clima: "Bem-te-vi", rega: "Sabiá Lite"};
  const PIOR = ["critico", "atencao", "encharcado", "ideal"];
  const NOMES = {encharcado: "Encharcado", ideal: "Ideal", atencao: "Atenção", critico: "Crítico"};
  registrarGuia("painel", {
    estado(e) {
      const solo = e.solo || [];
      const pior = PIOR.find(p => solo.some(s => s.estado === p));
      definir("resumoSolo", pior ? NOMES[pior] : "–");
      definir("resumoSoloDetalhe", solo.length ? solo.length + (solo.length > 1 ? " sensores" : " sensor") : "nenhum sensor");
      const c = e.clima;
      definir("resumoClima", c && c.temperatura != null ? num(c.temperatura, 1) + " <span>°C</span>" : "–", true);
      definir("resumoClimaDetalhe", c ? (c.chuva_hoje_mm != null ? num(c.chuva_hoje_mm, 1) + " mm hoje" : "") : "sem estação");
      const r = e.rega;
      const ligado = r && r.setores.find(s => s.ligado);
      definir("resumoRega", !r ? "–" : ligado ? "Setor " + ligado.n : "Parada");
      definir("resumoRegaDetalhe", !r ? "sem controlador" : r.proxima ? "próxima: " + r.proxima : "");
      const ms = e.modulos || [];
      definir("resumoModulos", ms.filter(m => m.no_ar).length + " <span>de " + ms.length + " no ar</span>", true);
      definir("resumoModulosDetalhe", "");
      $("listaModulos").innerHTML = ms.length ? ms.map(m => `<div class="item"><span><b>${texto(m.nome)}</b> <span class="suave pequeno">${TIPOS[m.tipo] || m.tipo}</span></span>` +
        `<span class="${m.no_ar ? "" : "suave"}">${m.no_ar ? "no ar" : "fora do ar"} · ${m.visto ? ha(e.agora - m.visto) : "nunca"}</span></div>`).join("")
        : `<p class="suave">Nenhum módulo ainda. Os módulos aparecem aqui quando mandarem a primeira mensagem.</p>`;
    },
    demo: agora => ({modulos: [
      {id: 1, tipo: "solo", nome: "Café gotejo", no_ar: true, visto: agora - 600},
      {id: 2, tipo: "solo", nome: "Café alto", no_ar: true, visto: agora - 1500},
      {id: 3, tipo: "clima", nome: "Estação", no_ar: true, visto: agora - 60},
      {id: 4, tipo: "rega", nome: "Sabiá Lite", no_ar: true, visto: agora - 30}]})
  });
})();
