/* =====================================================================
   Mapa do sítio (guia Solo, só no Ninho): imagem de satélite gratuita (Esri World Imagery,
   pelo Leaflet), os talhões desenhados por cima e a posição de cada módulo.
   - Cada talhão pode ter vários João-de-Barro, e cada João-de-Barro pode estar em vários talhões.
   - A cor do talhão é a do solo nele (a média dos sensores ligados a ele, pelos limites do Solo).
   - Passando o mouse (ou tocando, no celular) aparecem as informações.
   GET/POST /api/sitio -> {vista:[lat,lng,zoom], talhoes:[{id,nome,pontos,sensores}], modulos:{chave:[lat,lng]}}
   O Leaflet e a imagem vêm da internet: sem internet, o mapa avisa e o resto da guia continua.
   ===================================================================== */
(() => {
  const LEAFLET = "https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/";
  const IMAGEM = "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}";
  const NOMES_LUGAR = "https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}";
  const CORES = {encharcado: "#2B6CA3", ideal: "#2F6B4F", atencao: "#B7791F", critico: "#B42318", sem: "#8A8F87"};
  const NOMES = {encharcado: "Encharcado", ideal: "Ideal", atencao: "Atenção", critico: "Crítico", sem: "Sem leitura"};
  const TIPOS = {sabia: "Sabiá", sabialite: "Sabiá Lite", bemtevi: "Bem-te-vi (estação)", joaodebarro: "João-de-Barro", ninho: "Ninho"};
  const VISTA_PADRAO = [-19.82, -40.27, 14];

  const s = {dados: null, salvo: "", mapa: null, camadas: null, carregando: null, editando: false, desenhando: null,
             escolhido: null, posicionando: null, semInternet: false};
  let demoSitio = {vista: [-19.8236, -40.3138, 17], talhoes: [
    {id: "t1", nome: "Café de cima", sensores: ["joaodebarro"], pontos: [[-19.8226, -40.3156], [-19.8222, -40.3134], [-19.8235, -40.3129], [-19.8240, -40.3150]]},
    {id: "t2", nome: "Café de baixo", sensores: ["joaodebarro", "joaodebarro-2", "radio-joaodebarro-3"], pontos: [[-19.8242, -40.3148], [-19.8237, -40.3128], [-19.8250, -40.3124], [-19.8254, -40.3143]]}],
    modulos: {joaodebarro: [-19.8231, -40.3145], "joaodebarro-2": [-19.8247, -40.3138], "radio-joaodebarro-3": [-19.8249, -40.3131],
      sabia: [-19.8238, -40.3158], bemtevi: [-19.8229, -40.3127], ninho: [-19.8217, -40.3160]}};

  // ---- A área na guia Solo (antes dos cartões dos sensores)
  const secao = $("solo");
  const caixa = document.createElement("div");
  caixa.className = "cartao sitio";
  caixa.innerHTML = `
    <div class="linha sitio-topo"><div><b>Mapa do sítio</b><p class="suave pequeno" id="sitioResumo">Talhões e módulos sobre a imagem de satélite.</p></div>
      <div class="sitio-botoes" id="sitioBotoesVer"><button type="button" class="btn contorno" id="btnSitioEditar">Editar o mapa</button></div></div>
    <div class="sitio-edicao oculto" id="sitioEdicao">
      <div class="sitio-botoes">
        <button type="button" class="btn contorno" id="btnSitioTalhao">+ Novo talhão</button>
        <button type="button" class="btn contorno" id="btnSitioVista">Abrir sempre aqui</button>
        <span class="esp"></span>
        <button type="button" class="btn contorno" id="btnSitioDescartar">Descartar</button>
        <button type="button" class="btn" id="btnSitioSalvar">Salvar o mapa</button></div>
      <p class="ajuda" id="sitioDica"></p>
    </div>
    <div class="sitio-corpo"><div class="sitio-mapa" id="sitioMapa"><div class="sitio-aviso" id="sitioAviso">Carregando o mapa…</div></div>
      <aside class="sitio-painel oculto" id="sitioPainel"></aside></div>
    <div class="sitio-legenda">${["ideal", "atencao", "critico", "encharcado", "sem"].map(k => `<span><i style="background:${CORES[k]}"></i>${NOMES[k]}</span>`).join("")}</div>`;
  secao.insertBefore(caixa, secao.firstChild);

  // ---- Ajuda
  const limites = () => (app.estado && app.estado.solo_limites) || {encharcado: 85, atencao: 45, critico: 30};
  // Os João-de-Barro, pela lista de módulos do Ninho (a chave é o host; quem veio do rádio e entrou no
  // Wi-Fi responde também pelo nome antigo), com a leitura mais nova de cada um
  const todos = () => (app.estado && app.estado.todos) || [];
  const sensores = () => todos().filter(m => m.tipo === "joaodebarro").map(m => {
    const l = m.leitura || {};
    return {id: m.host, hosts: m.hosts, nome: m.nome, umidade: l.umidade, falha: l.falha, bateria: l.bateria, tempo: l.tempo, modulo: m};
  });
  const sensor = id => sensores().find(x => x.hosts.includes(String(id)));
  const temSensor = (t, x) => (t.sensores || []).some(id => x.hosts.includes(String(id)));
  const posicao = k => k.modulo ? noMapa(s.dados.modulos, k.modulo) : s.dados.modulos[k.chave];
  function estadoDe(u) {
    if (u == null) return "sem";
    const L = limites();
    return u >= L.encharcado ? "encharcado" : u >= L.atencao ? "ideal" : u >= L.critico ? "atencao" : "critico";
  }
  function soloDoTalhao(t) {
    const us = sensores().filter(x => temSensor(t, x) && x.umidade != null).map(x => x.umidade);
    const media = us.length ? us.reduce((a, b) => a + b, 0) / us.length : null;
    return {media, estado: estadoDe(media), n: us.length};
  }
  // Área em hectares (polígono pequeno: projeta em metros em volta do primeiro ponto)
  function hectares(pontos) {
    if (!pontos || pontos.length < 3) return 0;
    const R = 6371000, [la0] = pontos[0], k = Math.cos(la0 * Math.PI / 180);
    const xy = pontos.map(([la, lo]) => [lo * Math.PI / 180 * R * k, la * Math.PI / 180 * R]);
    let a = 0;
    for (let i = 0; i < xy.length; i++) { const [x1, y1] = xy[i], [x2, y2] = xy[(i + 1) % xy.length]; a += x1 * y2 - x2 * y1; }
    return Math.abs(a) / 2 / 10000;
  }
  // Os módulos que vão no mapa: os de solo pelos sensores (com a umidade) e os outros pela lista do Ninho
  function marcadores() {
    const lista = sensores().map(x => ({chave: x.id, tipo: "joaodebarro", nome: x.nome, sensor: x, modulo: x.modulo}));
    for (const m of todos()) if (m.tipo !== "joaodebarro") lista.push({chave: m.host, tipo: m.tipo, nome: m.nome, modulo: m});
    lista.push({chave: "ninho", tipo: "ninho", nome: (app.estado && app.estado.nome) || "Ninho"});
    return lista;
  }
  const novoId = () => "t" + Date.now().toString(36).slice(-6);
  const sujo = () => JSON.stringify(s.dados) !== s.salvo;

  // ---- Carregar o Leaflet só quando a guia abre
  function carregarLeaflet() {
    if (window.L) return Promise.resolve();
    if (s.carregando) return s.carregando;
    s.carregando = new Promise((ok, falha) => {
      const css = document.createElement("link");
      css.rel = "stylesheet"; css.href = LEAFLET + "leaflet.min.css";
      document.head.appendChild(css);
      const js = document.createElement("script");
      js.src = LEAFLET + "leaflet.min.js"; js.onload = ok; js.onerror = falha;
      document.head.appendChild(js);
      setTimeout(() => falha(new Error("demorou")), 15000);
    }).catch(e => { s.carregando = null; throw e; });
    return s.carregando;
  }

  async function abrir() {
    try {
      if (!s.dados) {
        const d = DEMO ? JSON.parse(JSON.stringify(demoSitio)) : await api("/api/sitio");
        s.dados = {vista: d.vista || null, talhoes: d.talhoes || [], modulos: d.modulos || {}};
        s.salvo = JSON.stringify(s.dados);
      }
      await carregarLeaflet();
    } catch (e) {
      s.semInternet = true;
      $("sitioAviso").innerHTML = "O mapa precisa de internet para carregar a imagem de satélite.<br>Sem ela, o resto da guia Solo funciona normalmente.";
      $("sitioAviso").classList.remove("oculto");
      return;
    }
    s.semInternet = false;
    $("sitioAviso").classList.add("oculto");
    if (!s.mapa) criarMapa();
    else s.mapa.invalidateSize();
    desenhar();
  }

  function criarMapa() {
    const v = s.dados.vista || VISTA_PADRAO;
    s.mapa = L.map("sitioMapa", {zoomControl: true, maxZoom: 20, doubleClickZoom: false}).setView([v[0], v[1]], v[2]);
    L.tileLayer(IMAGEM, {maxZoom: 20, maxNativeZoom: 19, attribution: "Imagem © Esri, Maxar, Earthstar Geographics"}).addTo(s.mapa);
    L.tileLayer(NOMES_LUGAR, {maxZoom: 20, maxNativeZoom: 19, opacity: 0.8}).addTo(s.mapa);
    s.camadas = L.layerGroup().addTo(s.mapa);
    s.mapa.on("click", e => aoClicarMapa(e.latlng));
    s.mapa.on("dblclick", () => { if (s.desenhando) concluirTalhao(); });
    if (!s.dados.vista && !DEMO) localizarPeloNavegador();
  }
  function localizarPeloNavegador() {
    if (!navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition(p => s.mapa && s.mapa.setView([p.coords.latitude, p.coords.longitude], 17), () => {}, {timeout: 8000});
  }

  // ---- Desenho
  function htmlTalhao(t) {
    const solo = soloDoTalhao(t), area = hectares(t.pontos);
    const linhas = (t.sensores || []).map(id => {
      const x = sensor(id);
      return x ? `<div class="sitio-linha"><i style="background:${CORES[estadoDe(x.umidade)]}"></i>${texto(x.nome)}<b>${x.falha ? "defeito" : x.umidade == null ? "–" : num(x.umidade, 1) + "%"}</b></div>`
               : `<div class="sitio-linha suave"><i></i>Sensor ${texto(id)} (sumiu da lista)</div>`;
    }).join("");
    return `<b>${texto(t.nome)}</b><div class="suave pequeno">${area ? num(area, area < 10 ? 2 : 1) + " ha" : ""}${solo.n ? " · média " + num(solo.media, 1) + "% · " + NOMES[solo.estado] : " · sem sensor de solo"}</div>${linhas}`;
  }
  function htmlMarcador(k) {
    if (k.sensor) {
      const x = k.sensor, est = estadoDe(x.umidade);
      const talhoes = s.dados.talhoes.filter(t => temSensor(t, x)).map(t => t.nome);
      return `<b>${texto(x.nome)}</b><div class="suave pequeno">João-de-Barro · ${x.falha ? "sensor com defeito" : NOMES[est]}</div>
        <div class="sitio-linha">Umidade<b>${x.umidade == null ? "–" : num(x.umidade, 1) + "%"}</b></div>
        ${x.bateria ? `<div class="sitio-linha">Bateria<b>${texto({boa: "Boa", media: "Média", fraca: "Fraca"}[x.bateria] || x.bateria)}</b></div>` : ""}
        <div class="sitio-linha">Leitura<b>${x.tempo ? ha(app.estado.agora - x.tempo) : "–"}</b></div>
        <div class="sitio-linha">Fala com o Ninho<b>${k.modulo && k.modulo.via === "radio" ? "pelo rádio" : "pelo Wi-Fi"}</b></div>
        <div class="suave pequeno">${talhoes.length ? "Talhões: " + talhoes.map(texto).join(", ") : "Em nenhum talhão"}</div>`;
    }
    const m = k.modulo;
    return `<b>${texto(k.nome)}</b><div class="suave pequeno">${TIPOS[k.tipo] || k.tipo}${m ? " · " + (m.no_ar ? "no ar" : "sem notícia") + " · " + (m.via === "radio" ? "pelo rádio" : "pelo Wi-Fi") : " · a central"}</div>`;
  }
  function corMarcador(k) {
    if (k.sensor) return CORES[estadoDe(k.sensor.umidade)];
    if (k.modulo && !k.modulo.no_ar) return CORES.sem;
    return {sabia: "#1F5F8B", sabialite: "#2B6CA3", bemtevi: "#7A5AA6", ninho: "#8B5A2B"}[k.tipo] || "#2F6B4F";
  }
  const LETRA = {joaodebarro: "J", sabia: "S", sabialite: "L", bemtevi: "B", ninho: "N"};

  function desenhar() {
    if (!s.mapa) return;
    s.camadas.clearLayers();
    for (const t of s.dados.talhoes) {
      const solo = soloDoTalhao(t), cor = CORES[solo.estado], escolhido = s.escolhido === t.id;
      const pol = L.polygon(t.pontos, {color: escolhido ? "#fff" : cor, weight: escolhido ? 3 : 2, fillColor: cor, fillOpacity: 0.32, dashArray: s.editando && !escolhido ? "4 4" : null});
      pol.bindTooltip(htmlTalhao(t), {sticky: true, className: "sitio-dica"});
      pol.on("click", ev => { if (s.desenhando || s.posicionando) return; L.DomEvent.stop(ev); if (s.editando) escolher(t.id); });
      pol.addTo(s.camadas);
      L.tooltip({permanent: true, direction: "center", className: "sitio-rotulo"}).setLatLng(pol.getBounds().getCenter()).setContent(texto(t.nome)).addTo(s.camadas);
      if (s.editando && escolhido) t.pontos.forEach((p, i) => {
        const v = L.marker(p, {draggable: true, icon: L.divIcon({className: "sitio-vertice", iconSize: [14, 14]})}).addTo(s.camadas);
        v.on("drag", e => { t.pontos[i] = arred(e.target.getLatLng()); pol.setLatLngs(t.pontos); });
        v.on("dragend", () => { desenhar(); mostrarPainel(); });
        v.on("contextmenu", () => { if (t.pontos.length > 3) { t.pontos.splice(i, 1); desenhar(); mostrarPainel(); } });
      });
    }
    if (s.desenhando && s.desenhando.length) {
      L.polyline(s.desenhando, {color: "#fff", weight: 2, dashArray: "5 5"}).addTo(s.camadas);
      s.desenhando.forEach(p => L.circleMarker(p, {radius: 5, color: "#fff", fillColor: "#2F6B4F", fillOpacity: 1}).addTo(s.camadas));
    }
    const ks = marcadores();
    let fora = [];
    for (const k of ks) {
      const p = posicao(k);
      if (!p) { fora.push(k); continue; }
      const mk = L.marker(p, {draggable: s.editando, icon: L.divIcon({className: "sitio-modulo",
        html: `<span style="background:${corMarcador(k)}">${LETRA[k.tipo] || "?"}</span>`, iconSize: [28, 28], iconAnchor: [14, 14]})});
      mk.bindTooltip(htmlMarcador(k), {direction: "top", offset: [0, -12], className: "sitio-dica"});
      mk.on("dragend", e => { s.dados.modulos[k.chave] = arred(e.target.getLatLng()); atualizarBotoes(); });
      mk.addTo(s.camadas);
    }
    const nT = s.dados.talhoes.length, nM = ks.length - fora.length;
    $("sitioResumo").textContent = nT || nM
      ? `${nT} ${nT === 1 ? "talhão" : "talhões"}, ${num(s.dados.talhoes.reduce((a, t) => a + hectares(t.pontos), 0), 1)} ha · ${nM} de ${ks.length} módulos no mapa`
      : "Nenhum talhão ainda. Toque em \"Editar o mapa\" para desenhar.";
    if (s.editando) mostrarPainel(fora);
    atualizarBotoes();
  }
  const arred = ll => [Math.round(ll.lat * 1e6) / 1e6, Math.round(ll.lng * 1e6) / 1e6];

  // ---- Edição
  function dica(t) { $("sitioDica").textContent = t; }
  function atualizarBotoes() {
    if (!s.editando) return;
    $("btnSitioSalvar").disabled = !sujo();
    if (s.desenhando) dica(`Toque no mapa para marcar os cantos do talhão (${s.desenhando.length} até agora). Toque duas vezes, ou em "Concluir", para fechar.`);
    else if (s.posicionando) dica("Toque no mapa onde o módulo está.");
    else dica("Toque num talhão para mudar o nome, os sensores ou os cantos. Arraste os módulos para ajustar o lugar.");
  }
  function aoClicarMapa(ll) {
    if (s.desenhando) { s.desenhando.push(arred(ll)); desenhar(); mostrarPainel(); return; }
    if (s.posicionando) { s.dados.modulos[s.posicionando] = arred(ll); s.posicionando = null; desenhar(); return; }
    if (s.escolhido) { s.escolhido = null; desenhar(); }
  }
  function escolher(id) { s.escolhido = id; s.desenhando = null; s.posicionando = null; desenhar(); }

  function concluirTalhao() {
    const pts = s.desenhando;
    if (!pts || pts.length < 3) return toast("Marque pelo menos 3 cantos.");
    const t = {id: novoId(), nome: "Talhão " + (s.dados.talhoes.length + 1), pontos: pts, sensores: []};
    // Já liga os sensores que estiverem dentro do desenho
    for (const x of sensores()) { const p = noMapa(s.dados.modulos, x.modulo); if (p && dentro(p, pts)) t.sensores.push(String(x.id)); }
    s.dados.talhoes.push(t); s.desenhando = null; s.escolhido = t.id; desenhar();
    setTimeout(() => { const n = $("sitioNome"); if (n) { n.focus(); n.select(); } }, 50);
  }
  function dentro([y, x], pts) {
    let c = false;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      const [yi, xi] = pts[i], [yj, xj] = pts[j];
      if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) c = !c;
    }
    return c;
  }

  function mostrarPainel(fora) {
    const p = $("sitioPainel");
    p.classList.toggle("oculto", !s.editando);
    if (!s.editando) return;
    if (fora === undefined) fora = marcadores().filter(k => !posicao(k));
    const t = s.dados.talhoes.find(x => x.id === s.escolhido);
    let h = "";
    if (s.desenhando) {
      h = `<p class="titulo-secao">Novo talhão</p><p class="suave pequeno">${s.desenhando.length} cantos marcados.</p>
        <div class="sitio-botoes"><button type="button" class="btn contorno" data-sitio="desfazer">Desfazer o último</button>
        <button type="button" class="btn contorno" data-sitio="cancelar">Cancelar</button>
        <button type="button" class="btn" data-sitio="concluir">Concluir</button></div>`;
    } else if (t) {
      const lista = sensores();
      h = `<p class="titulo-secao">Talhão</p>
        <div class="campo"><label for="sitioNome">Nome</label><input type="text" id="sitioNome" maxlength="40" value="${texto(t.nome)}"></div>
        <p class="suave pequeno">${num(hectares(t.pontos), 2)} ha · ${t.pontos.length} cantos. Arraste os cantos brancos; clique com o botão direito num canto para tirá-lo.</p>
        <p class="rotulo">Sensores de solo neste talhão</p>
        ${lista.length ? lista.map(x => `<label class="sitio-marcar"><input type="checkbox" data-sensor="${texto(x.id)}" ${temSensor(t, x) ? "checked" : ""}> ${texto(x.nome)}</label>`).join("")
          : `<p class="suave pequeno">Nenhum João-de-Barro ainda.</p>`}
        <p class="ajuda">Um sensor pode ficar em vários talhões, e um talhão pode ter vários sensores.</p>
        <div class="sitio-botoes"><button type="button" class="btn perigo" data-sitio="apagar">Apagar o talhão</button>
        <button type="button" class="btn contorno" data-sitio="pronto">Pronto</button></div>`;
    } else {
      h = `<p class="titulo-secao">Módulos fora do mapa</p>` + (fora.length
        ? fora.map(k => `<div class="sitio-linha"><i style="background:${corMarcador(k)}"></i>${texto(k.nome)}<button type="button" class="btn contorno pequeno" data-por="${texto(k.chave)}">${s.posicionando === k.chave ? "Toque no mapa…" : "Pôr no mapa"}</button></div>`).join("")
        : `<p class="suave pequeno">Todos os módulos já estão no mapa.</p>`);
    }
    p.innerHTML = h;
    const nome = $("sitioNome");
    if (nome) nome.oninput = () => { t.nome = nome.value.trim() || "Talhão"; atualizarBotoes(); };
  }
  $("sitioPainel").addEventListener("change", ev => {
    const c = ev.target.closest("[data-sensor]"), t = s.dados.talhoes.find(x => x.id === s.escolhido);
    if (!c || !t) return;
    const id = c.dataset.sensor, x = sensor(id), dele = x ? x.hosts : [id];
    t.sensores = (t.sensores || []).map(String).filter(h => !dele.includes(h));
    if (c.checked) t.sensores.push(id);
    desenhar();
  });
  $("sitioPainel").addEventListener("click", ev => {
    const por = ev.target.closest("[data-por]");
    if (por) { s.posicionando = por.dataset.por; mostrarPainel(); atualizarBotoes(); return; }
    const b = ev.target.closest("[data-sitio]");
    if (!b) return;
    const a = b.dataset.sitio;
    if (a === "concluir") concluirTalhao();
    else if (a === "cancelar") { s.desenhando = null; desenhar(); }
    else if (a === "desfazer") { s.desenhando.pop(); desenhar(); mostrarPainel(); }
    else if (a === "pronto") { s.escolhido = null; desenhar(); }
    else if (a === "apagar") {
      const t = s.dados.talhoes.find(x => x.id === s.escolhido);
      confirmar("Apagar o talhão?", `"${t.nome}" sai do mapa. Os sensores continuam.`, "Apagar", () => {
        s.dados.talhoes = s.dados.talhoes.filter(x => x.id !== t.id); s.escolhido = null; desenhar();
      });
    }
  });

  function editar(sim) {
    s.editando = sim; s.escolhido = null; s.desenhando = null; s.posicionando = null;
    $("sitioEdicao").classList.toggle("oculto", !sim);
    $("sitioBotoesVer").classList.toggle("oculto", sim);
    caixa.classList.toggle("editando", sim);
    if (s.mapa) setTimeout(() => s.mapa.invalidateSize(), 50);
    desenhar(); mostrarPainel();
  }
  $("btnSitioEditar").onclick = () => {
    if (s.semInternet || !s.mapa) return toast("O mapa ainda não carregou.");
    if (!token && !DEMO) { mostrarEntrar(); return toast("Entre com a senha para editar o mapa."); }
    editar(true);
  };
  $("btnSitioTalhao").onclick = () => { s.escolhido = null; s.posicionando = null; s.desenhando = []; desenhar(); mostrarPainel(); };
  $("btnSitioVista").onclick = () => {
    const c = s.mapa.getCenter();
    s.dados.vista = [...arred(c), s.mapa.getZoom()];
    atualizarBotoes(); toast("O mapa vai abrir nesta vista depois de salvar.");
  };
  $("btnSitioDescartar").onclick = () => {
    const sair = () => { s.dados = JSON.parse(s.salvo); editar(false); };
    sujo() ? confirmar("Descartar as mudanças?", "O mapa volta a como estava salvo.", "Descartar", sair) : sair();
  };
  $("btnSitioSalvar").onclick = async () => {
    if (s.desenhando) return toast("Conclua ou cancele o talhão que está desenhando.");
    try {
      if (DEMO) demoSitio = JSON.parse(JSON.stringify(s.dados));
      else await api("/api/sitio", s.dados);
      s.salvo = JSON.stringify(s.dados); toast("Mapa salvo."); editar(false);
    } catch (e) { toast(e.message); }
  };

  // ---- Ligar na guia Solo (a guia é da base comum: só acrescenta)
  const g = GUIAS.solo, abrirAntes = g.abrir, estadoAntes = g.estado;
  g.abrir = () => { if (abrirAntes) abrirAntes(); abrir(); };
  g.estado = e => { estadoAntes.call(g, e); if (s.mapa && app.pagina === "solo" && !s.editando) desenhar(); };
  // Os talhões de cada sensor (para o relatório e outras guias)
  window.talhoesDoSensor = id => {
    const x = sensor(id), hosts = x ? x.hosts : [String(id)];
    return ((s.dados && s.dados.talhoes) || []).filter(t => temSensor(t, {hosts})).map(t => t.nome);
  };
})();
