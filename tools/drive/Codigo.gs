/**
 * NINHO - recebe o registro do Ninho, grava no Google Drive e confere as planilhas dos módulos.
 *
 * 1. Receber (doPost): o Ninho manda, uma vez por dia encerrado (e o de hoje até a hora),
 *    o arquivo CSV daquele dia (POST com o texto no corpo e ?dia=AAAA-MM-DD no endereço).
 *    Cada linha é "HH:MM;modulo;serie=valor;serie=valor..." (lib/Central/src/Linha.h).
 *    O script grava numa planilha por mês ("NINHO 2026-12"), na pasta "NINHO", uma linha por
 *    valor (dia, hora, modulo, serie, valor), e responde {"ok":true}. Reenviar o mesmo dia não duplica.
 *
 * 2. Conferir (doGet?conferir=1, ou a função conferir() no editor): cada módulo também manda o
 *    registro dele para a pasta dele (JOAO DE BARRO, BEM-TE-VI, SABIA, SABIA-LITE). Este script
 *    lê essas planilhas e conta quantas linhas cada pasta tem por dia nos últimos 14 dias, ao lado
 *    do que o Ninho registrou. Assim dá para ver se algum caminho falhou (rádio, Wi-Fi ou Drive).
 *    O resultado vai para a aba "Conferência" da planilha do mês e volta em JSON para a página do Ninho.
 *    Precisa estar na MESMA conta do Google que recebe os módulos.
 *
 * Como instalar: docs/drive.md.
 */

const PASTA = "NINHO";
const CABECALHO = ["dia", "hora", "modulo", "serie", "valor"];
const PASTAS_DOS_MODULOS = ["JOAO DE BARRO", "BEM-TE-VI", "SABIA", "SABIA-LITE"];
const DIAS_CONFERIDOS = 14;

function doPost(e) {
  const trava = LockService.getScriptLock();
  try {
    trava.waitLock(20000);
    const dia = String((e.parameter && e.parameter.dia) || "");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dia)) return responder({ ok: false, erro: "dia invalido" });
    const texto = (e.postData && e.postData.contents) || "";
    const linhas = [];
    texto.split(/\r?\n/).forEach(function (l) {
      const campos = l.split(";");
      if (campos.length < 3 || !/^\d\d:\d\d$/.test(campos[0])) return;
      for (let i = 2; i < campos.length; i++) {
        const par = campos[i].split("=");
        if (par.length !== 2) continue;
        const v = Number(par[1]);
        linhas.push([dia, campos[0], "'" + campos[1], "'" + par[0], isNaN(v) ? "'" + par[1] : v]);
      }
    });
    const aba = abaDoMes(dia);
    apagarDia(aba, dia);
    if (linhas.length > 0) aba.getRange(aba.getLastRow() + 1, 1, linhas.length, CABECALHO.length).setValues(linhas);
    return responder({ ok: true, linhas: linhas.length });
  } catch (erro) {
    return responder({ ok: false, erro: String(erro) });
  } finally {
    trava.releaseLock();
  }
}

// Sem nada: mostra se o script está no ar. Com ?conferir=1: a conferência em JSON.
function doGet(e) {
  if (e && e.parameter && e.parameter.conferir) return responder(conferir());
  return responder({ ok: true, servico: "NINHO" });
}

function responder(objeto) {
  return ContentService.createTextOutput(JSON.stringify(objeto)).setMimeType(ContentService.MimeType.JSON);
}

function pasta(nome, criar) {
  const pastas = DriveApp.getFoldersByName(nome);
  if (pastas.hasNext()) return pastas.next();
  return criar ? DriveApp.createFolder(nome) : null;
}

function planilhaDoMes(dia) {
  const nome = "NINHO " + dia.slice(0, 7);
  const p = pasta(PASTA, true);
  const arquivos = p.getFilesByName(nome);
  if (arquivos.hasNext()) return SpreadsheetApp.open(arquivos.next());
  const planilha = SpreadsheetApp.create(nome);
  DriveApp.getFileById(planilha.getId()).moveTo(p);
  return planilha;
}

function abaDoMes(dia) {
  const aba = planilhaDoMes(dia).getSheets()[0];
  if (aba.getLastRow() === 0) {
    aba.appendRow(CABECALHO);
    aba.setFrozenRows(1);
    aba.getRange("A:B").setNumberFormat("@");  // data e hora como texto, para comparar ao reenviar
  }
  return aba;
}

function apagarDia(aba, dia) {
  const ultima = aba.getLastRow();
  if (ultima < 2) return;
  const dias = aba.getRange(2, 1, ultima - 1, 1).getDisplayValues();
  let fim = -1;
  for (let i = dias.length - 1; i >= -1; i--) {
    const igual = i >= 0 && dias[i][0] === dia;
    if (igual && fim < 0) fim = i;
    if (!igual && fim >= 0) {
      aba.deleteRows(i + 3, fim - i);
      fim = -1;
    }
  }
}

function texto(d) {
  return Utilities.formatDate(d, Session.getScriptTimeZone(), "yyyy-MM-dd");
}

// Conta as linhas por dia de todas as planilhas de uma pasta (a coluna "dia" de cada uma).
function contarPorDia(nomePasta, desde) {
  const contagem = {};
  const p = pasta(nomePasta, false);
  if (!p) return null;
  const arquivos = p.getFilesByType(MimeType.GOOGLE_SHEETS);
  while (arquivos.hasNext()) {
    const arq = arquivos.next();
    if (arq.getLastUpdated() < new Date(desde + "T00:00:00")) continue;  // planilha velha: nem abre
    const aba = SpreadsheetApp.open(arq).getSheets()[0];
    const ultima = aba.getLastRow();
    if (ultima < 2) continue;
    const cab = aba.getRange(1, 1, 1, aba.getLastColumn()).getDisplayValues()[0];
    const col = cab.indexOf("dia");
    if (col < 0) continue;
    aba.getRange(2, col + 1, ultima - 1, 1).getDisplayValues().forEach(function (l) {
      const d = String(l[0]).slice(0, 10);
      if (d >= desde) contagem[d] = (contagem[d] || 0) + 1;
    });
  }
  return contagem;
}

// Módulos que o Ninho registrou em cada dia
function modulosDoNinho(desde) {
  const vistos = {};
  const p = pasta(PASTA, false);
  if (!p) return vistos;
  const arquivos = p.getFilesByType(MimeType.GOOGLE_SHEETS);
  while (arquivos.hasNext()) {
    const arq = arquivos.next();
    if (arq.getLastUpdated() < new Date(desde + "T00:00:00")) continue;
    const aba = SpreadsheetApp.open(arq).getSheets()[0];
    const ultima = aba.getLastRow();
    if (ultima < 2) continue;
    aba.getRange(2, 1, ultima - 1, 3).getDisplayValues().forEach(function (l) {
      if (l[0] < desde) return;
      vistos[l[0]] = vistos[l[0]] || {};
      vistos[l[0]][l[2]] = (vistos[l[0]][l[2]] || 0) + 1;
    });
  }
  return vistos;
}

function conferir() {
  const hoje = new Date();
  const dias = [];
  for (let i = DIAS_CONFERIDOS - 1; i >= 0; i--) dias.push(texto(new Date(hoje.getTime() - i * 86400000)));
  const desde = dias[0];
  const pastas = {};
  PASTAS_DOS_MODULOS.forEach(function (n) { pastas[n] = contarPorDia(n, desde); });
  const ninho = modulosDoNinho(desde);
  const resultado = { ok: true, dias: dias, pastas: pastas, ninho: ninho, quando: new Date().toISOString() };

  // Aba "Conferência" na planilha do mês: um dia por linha
  const planilha = planilhaDoMes(dias[dias.length - 1]);
  const aba = planilha.getSheetByName("Conferência") || planilha.insertSheet("Conferência");
  aba.clear();
  const linhas = [["dia"].concat(PASTAS_DOS_MODULOS).concat(["módulos no Ninho"])];
  dias.forEach(function (d) {
    linhas.push([d].concat(PASTAS_DOS_MODULOS.map(function (n) {
      return pastas[n] === null ? "sem pasta" : pastas[n][d] || 0;
    })).concat([Object.keys(ninho[d] || {}).join(", ")]));
  });
  aba.getRange(1, 1, linhas.length, linhas[0].length).setValues(linhas);
  aba.setFrozenRows(1);
  return resultado;
}
