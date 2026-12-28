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
      const velho = c && c.tempo > HORA_MINIMA && e.agora - c.tempo > 900;
      definir("resumoClimaDetalhe", !c ? "sem estação" : velho ? ha(e.agora - c.tempo) : c.chuva_hoje_mm != null ? num(c.chuva_hoje_mm, 1) + " mm hoje" : "");
      const regas = (e.regas || []).concat(e.regaRadio ? [e.regaRadio] : []);
      const atuais = regas.filter(r => r.modulo ? r.modulo.wifi : r.recente);  // com notícia agora
      const regando = atuais.map(r => r.setores.find(s => s.ligado)).filter(Boolean);
      definir("resumoRega", !atuais.length ? "–" : regando.length ? "Setor " + regando.map(s => s.n).join(", ") : "Parada");
      definir("resumoRegaDetalhe", !regas.length ? "sem controlador" : !atuais.length ? "sem notícia" : atuais[0].proxima ? "próxima: " + atuais[0].proxima : "");
      const ms = e.todos || [];
      definir("resumoModulos", ms.filter(m => m.no_ar).length + " <span>de " + ms.length + " no ar</span>", true);
      definir("resumoModulosDetalhe", avisos.length ? avisos.length + (avisos.length > 1 ? " avisos" : " aviso") : "tudo certo");

      const ordenados = ms.slice().sort((a, b) => ORDEM.indexOf(a.tipo) - ORDEM.indexOf(b.tipo));
      $("cartoesModulos").innerHTML = ordenados.length ? ordenados.map(m => {
        const t = TIPOS_MODULO[m.tipo] || {nome: "Módulo"};
        const tem = (e.avisos || []).some(a => a.chave === m.chave && a.nivel === "erro");
        return `<div class="cartao modulo${m.no_ar ? "" : " fora"}${tem ? " com-erro" : ""}">
          <div class="linha"><span class="suave pequeno">${t.nome} · ${m.wifi || (m.radio == null && m.via !== "radio") ? "Wi-Fi" : "rádio"}</span>
            <span class="selo${m.no_ar ? " no-ar" : ""}">${m.no_ar ? "no ar" : "fora do ar"}</span></div>
          <h3>${texto(m.nome)}</h3>
          <p>${texto(resumoModulo(m, e))}</p>
          <p class="suave pequeno">${m.visto_ha == null ? "ainda não respondeu" : m.visto_ha < 90 ? "respondeu agora" : "respondeu " + ha(m.visto_ha)}${m.ip ? " · " + texto(m.ip) : ""}</p>
          ${m.ip && (m.wifi || m.radio == null) ? `<a class="pequeno" href="http://${texto(m.ip)}/" target="_blank" rel="noopener">Abrir a página dele ›</a>` : ""}
        </div>`;
      }).join("") : `<div class="cartao"><p class="suave">Nenhum módulo ainda. Ligue os módulos no mesmo Wi-Fi que o Ninho: eles aparecem aqui sozinhos em alguns minutos. Também dá para procurar ou adicionar pelo endereço em Ajustes › Módulos.</p></div>`;
    }
  });
})();

/* Mapa do sítio: foto de fundo (/mapa.jpg, opcional) e um ponto por módulo, na cor do estado dele.
   GET /api/mapa -> {pontos: {host: [x%, y%]}, foto, foto_max}; POST /api/mapa {pontos}; POST /api/mapa/foto (multipart). */
(() => {
  const mapa = {pontos: {}, foto: false, fotoMax: 70000, editando: false, carregado: false, versao: Date.now()};
  const caixa = $("mapa");

  function cor(m) {
    if (!m.no_ar) return "fora";
    const l = m.leitura;
    if (m.tipo === "joaodebarro") return l && l.falha ? "critico" : (l && l.estado) || "ideal";
    if ((m.tipo === "sabia" || m.tipo === "sabialite") && regandoAgora(m)) return "regando";
    return "ideal";
  }
  function valor(m) {
    const l = m.leitura;
    if (m.tipo === "joaodebarro" && l) return l.falha ? "defeito" : l.umidade != null ? num(l.umidade) + "%" : "";
    if (m.tipo === "bemtevi" && m.clima && m.clima.temperatura != null) return num(m.clima.temperatura, 1) + "°";
    if ((m.tipo === "sabia" || m.tipo === "sabialite") && regandoAgora(m)) return "setor " + regandoAgora(m);
    return "";
  }

  function desenhar() {
    const ms = ((app.estado && app.estado.todos) || []).filter(m => m.host);
    const fora = [];
    let k = 0;
    const html = ms.map(m => {
      let p = noMapa(mapa.pontos, m);
      if (!p) { if (!mapa.editando) return ""; fora.push(m.nome); p = [4 + (k % 4) * 6, 6 + Math.floor(k / 4) * 8]; k++; }
      return `<div class="ponto-mapa ${cor(m)}${mapa.editando ? " arrastavel" : ""}" data-host="${texto(m.host)}" style="left:${p[0]}%;top:${p[1]}%">
        <i></i><span><b>${texto(m.nome)}</b>${valor(m) ? " " + texto(valor(m)) : ""}</span></div>`;
    }).join("");
    caixa.querySelectorAll(".ponto-mapa").forEach(e => e.remove());
    caixa.insertAdjacentHTML("beforeend", html);
    if (mapa.foto && !DEMO && caixa.dataset.versao !== String(mapa.versao)) {
      caixa.dataset.versao = mapa.versao;
      const img = new Image();
      img.onload = () => { caixa.style.aspectRatio = img.naturalWidth + " / " + img.naturalHeight; caixa.style.backgroundImage = `url(${img.src})`; };
      img.src = "/mapa.jpg?v=" + mapa.versao;
    }
    caixa.classList.toggle("com-foto", mapa.foto);
    $("mapaVazio").classList.toggle("oculto", mapa.foto || Object.keys(mapa.pontos).length > 0 || mapa.editando);
    $("mapaFora").textContent = fora.length ? "Ainda fora do mapa: " + fora.join(", ") + "." : "";
  }

  async function carregar() {
    try {
      const r = DEMO ? {pontos: {joaodebarro: [30, 40], "joaodebarro-2": [62, 28], bemtevi: [48, 70], sabia: [20, 75]}, foto: false} : await api("/api/mapa");
      mapa.pontos = r.pontos || {}; mapa.foto = !!r.foto; mapa.fotoMax = r.foto_max || 70000; mapa.carregado = true;
    } catch (e) {}
    desenhar();
  }

  // arrastar com o dedo ou o mouse
  let arrastando = null;
  caixa.addEventListener("pointerdown", ev => {
    const p = ev.target.closest(".ponto-mapa");
    if (!mapa.editando || !p) return;
    arrastando = p; p.setPointerCapture(ev.pointerId); ev.preventDefault();
  });
  caixa.addEventListener("pointermove", ev => {
    if (!arrastando) return;
    const r = caixa.getBoundingClientRect();
    const x = Math.max(0, Math.min(100, (ev.clientX - r.left) / r.width * 100)), y = Math.max(0, Math.min(100, (ev.clientY - r.top) / r.height * 100));
    arrastando.style.left = x + "%"; arrastando.style.top = y + "%";
    mapa.pontos[arrastando.dataset.host] = [Math.round(x * 10) / 10, Math.round(y * 10) / 10];
  });
  caixa.addEventListener("pointerup", () => { arrastando = null; });

  let antes = null;
  $("btnArrumarMapa").onclick = () => {
    if (!token && !DEMO) { toast("Entre em Ajustes com a senha primeiro."); return; }
    antes = JSON.stringify(mapa.pontos);
    mapa.editando = true; $("mapaEdicao").classList.remove("oculto"); $("btnArrumarMapa").classList.add("oculto"); desenhar();
  };
  function sair() { mapa.editando = false; $("mapaEdicao").classList.add("oculto"); $("btnArrumarMapa").classList.remove("oculto"); desenhar(); }
  $("btnCancelarMapa").onclick = () => { mapa.pontos = JSON.parse(antes || "{}"); sair(); };
  $("btnSalvarMapa").onclick = async () => {
    try { await api("/api/mapa", {pontos: mapa.pontos}); toast("Mapa salvo."); sair(); } catch (e) { toast(e.message); }
  };

  // A foto é diminuída aqui no aparelho antes de ir para o Ninho (a memória da placa é pequena)
  $("arqMapa").addEventListener("change", async ev => {
    const f = ev.target.files[0]; ev.target.value = "";
    if (!f) return;
    try {
      const img = await createImageBitmap(f);
      let lado = mapa.fotoMax > 100000 ? 1400 : 800, qualidade = 0.7, blob;
      for (let tentativa = 0; tentativa < 6; tentativa++) {
        const esc = Math.min(1, lado / Math.max(img.width, img.height));
        const c = document.createElement("canvas");
        c.width = Math.round(img.width * esc); c.height = Math.round(img.height * esc);
        c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
        blob = await new Promise(r => c.toBlob(r, "image/jpeg", qualidade));
        if (blob.size <= mapa.fotoMax) break;
        lado = Math.round(lado * 0.8); qualidade = Math.max(0.4, qualidade - 0.1);
      }
      caixa.style.aspectRatio = img.width + " / " + img.height;
      if (DEMO) { caixa.style.backgroundImage = `url(${URL.createObjectURL(blob)})`; caixa.classList.add("com-foto"); $("mapaVazio").classList.add("oculto"); return; }
      const dados = new FormData();
      dados.append("foto", blob, "mapa.jpg");
      const r = await fetch("/api/mapa/foto", {method: "POST", headers: {"X-Token": token}, body: dados});
      const resp = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(resp.erro || "erro " + r.status);
      mapa.foto = true; mapa.versao = Date.now(); toast("Foto trocada."); desenhar();
    } catch (e) { toast("A foto não foi: " + e.message); }
  });

  GUIAS.painel.abrir = () => { if (!mapa.carregado) carregar(); };
  const estadoPainel = GUIAS.painel.estado;
  GUIAS.painel.estado = e => { estadoPainel(e); if (!mapa.carregado) carregar(); else if (!arrastando) desenhar(); };
})();
