/**
 * NINHO - painel na web, direto do Drive: os gráficos de todos os módulos, lidos das
 * planilhas "NINHO AAAA-MM" (gravadas por tools/drive/Codigo.gs), abertos por um link.
 *
 * É um projeto SEPARADO do que recebe os dados, publicado com acesso "Somente eu".
 * Painel.html é gerado por gerar.py (usa o mesmo gráfico da página do Ninho).
 */

const PASTA = "NINHO";
const PONTOS_POR_SERIE = 800;

function doGet() {
  return HtmlService.createHtmlOutputFromFile("Painel")
    .setTitle("Ninho")
    .addMetaTag("viewport", "width=device-width, initial-scale=1");
}

function planilhasDoPeriodo(desde, ate) {
  const pasta = DriveApp.getFoldersByName(PASTA);
  if (!pasta.hasNext()) return [];
  const p = pasta.next();
  const lista = [];
  const d = new Date(desde * 1000);
  d.setDate(1);
  while (d.getTime() / 1000 <= ate) {
    const nome = "NINHO " + Utilities.formatDate(d, Session.getScriptTimeZone(), "yyyy-MM");
    const arquivos = p.getFilesByName(nome);
    if (arquivos.hasNext()) lista.push(SpreadsheetApp.open(arquivos.next()).getSheets()[0]);
    d.setMonth(d.getMonth() + 1);
  }
  return lista;
}

// Linhas (dia, hora, modulo, serie, valor) do período -> {"modulo.serie": [[segundos, valor], ...]}
function dados(desde, ate) {
  const series = {};
  planilhasDoPeriodo(desde, ate).forEach(function (aba) {
    const ultima = aba.getLastRow();
    if (ultima < 2) return;
    aba.getRange(2, 1, ultima - 1, 5).getValues().forEach(function (l) {
      const dia = String(l[0]), hora = String(l[1]);
      const p = dia.split("-").map(Number), h = hora.split(":").map(Number);
      if (p.length !== 3 || h.length !== 2) return;
      const t = new Date(p[0], p[1] - 1, p[2], h[0], h[1]).getTime() / 1000;
      if (t < desde || t > ate || typeof l[4] !== "number") return;
      const chave = String(l[2]) + "." + String(l[3]);
      (series[chave] = series[chave] || []).push([t, l[4]]);
    });
  });
  Object.keys(series).forEach(function (k) {
    const s = series[k].sort(function (a, b) { return a[0] - b[0]; });
    const pulo = Math.ceil(s.length / PONTOS_POR_SERIE);
    if (pulo > 1) series[k] = s.filter(function (_, i) { return i % pulo === 0; });
  });
  return series;
}

// Que séries existem (últimos 35 dias), para montar a escolha
function lista() {
  const ate = Date.now() / 1000;
  return Object.keys(dados(ate - 35 * 86400, ate));
}
