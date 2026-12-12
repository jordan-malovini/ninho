/* Painel do Ninho: faixa de avisos, um número por área e um cartão por módulo.
   Usa e.todos, e.avisos, e.solo, e.clima e e.rega montados em modulo.js (prepararEstado). */
(() => {
  const PIOR = ["critico", "atencao", "encharcado", "ideal"];
  const ORDEM = ["sabia", "sabialite", "bemtevi", "joaodebarro", "outro"];
  registrarGuia("painel", {
    estado(e) {
      const avisos = e.avisos || [];
      $("painelAvisos").classList.toggle("oculto", !avisos.length);
      $("painelAvisos").innerHTML = avisos.map(a => `<div class="aviso ${a.nivel === "erro" ? "erro" : ""}">${texto(a.texto)}</div>`).join("");

      const solo = e.solo || [];
      const pior = PIOR.find(p => solo.some(s => s.estado === p));
      definir("resumoSolo", pior ? ESTADO_SOLO[pior] : "–");
      definir("resumoSoloDetalhe", solo.length ? solo.length + (solo.length > 1 ? " sensores" : " sensor") : "nenhum sensor");
      const c = e.clima;
      definir("resumoClima", c && c.temperatura != null ? num(c.temperatura, 1) + " <span>°C</span>" : "–", true);
      definir("resumoClimaDetalhe", c ? (c.chuva_hoje_mm != null ? num(c.chuva_hoje_mm, 1) + " mm hoje" : "") : "sem estação");
      const regas = e.regas && e.regas.length ? e.regas : e.rega ? [e.rega] : [];
      const regando = regas.map(r => r.setores.find(s => s.ligado)).filter(Boolean);
      definir("resumoRega", !regas.length ? "–" : regando.length ? "Setor " + regando.map(s => s.n).join(", ") : "Parada");
      definir("resumoRegaDetalhe", !regas.length ? "sem controlador" : regas[0].proxima ? "próxima: " + regas[0].proxima : "");
      const ms = e.todos || [];
      definir("resumoModulos", ms.filter(m => m.no_ar).length + " <span>de " + ms.length + " no ar</span>", true);
      definir("resumoModulosDetalhe", avisos.length ? avisos.length + (avisos.length > 1 ? " avisos" : " aviso") : "tudo certo");

      const ordenados = ms.slice().sort((a, b) => ORDEM.indexOf(a.tipo) - ORDEM.indexOf(b.tipo));
      $("cartoesModulos").innerHTML = ordenados.length ? ordenados.map(m => {
        const t = TIPOS_MODULO[m.tipo] || {nome: "Módulo"};
        const tem = (e.avisos || []).some(a => a.chave === m.chave && a.nivel === "erro");
        return `<div class="cartao modulo${m.no_ar ? "" : " fora"}${tem ? " com-erro" : ""}">
          <div class="linha"><span class="suave pequeno">${t.nome} · ${m.via === "radio" ? "rádio" : "Wi-Fi"}</span>
            <span class="selo${m.no_ar ? " no-ar" : ""}">${m.no_ar ? "no ar" : "fora do ar"}</span></div>
          <h3>${texto(m.nome)}</h3>
          <p>${texto(resumoModulo(m, e))}</p>
          <p class="suave pequeno">${m.visto_ha == null ? "ainda não respondeu" : m.visto_ha < 90 ? "respondeu agora" : "respondeu " + ha(m.visto_ha)}${m.ip ? " · " + texto(m.ip) : ""}</p>
          ${m.ip ? `<a class="pequeno" href="http://${texto(m.ip)}/" target="_blank" rel="noopener">Abrir a página dele ›</a>` : ""}
        </div>`;
      }).join("") : `<div class="cartao"><p class="suave">Nenhum módulo ainda. Ligue os módulos no mesmo Wi-Fi da casa que o Ninho: eles aparecem aqui sozinhos em alguns minutos. Também dá para procurar ou adicionar pelo endereço em Ajustes › Módulos.</p></div>`;
    }
  });
})();
