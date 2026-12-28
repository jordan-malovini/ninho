#include "registro.h"

#include <HTTPClient.h>
#include <LittleFS.h>
#include <Preferences.h>
#include <SD.h>
#include <SPI.h>
#include <WiFiClientSecure.h>

#include <algorithm>
#include <map>
#include <vector>

#include "Base.h"
#include "Hora.h"
#include "Linha.h"
#include "Rede.h"
#include "modulos.h"
#include "pinos.h"

namespace ninho {

namespace {

constexpr uint8_t USO_LIMPAR_PCT = 80, USO_ALVO_PCT = 65;
constexpr uint32_t DIAS_NO_CARTAO = 365;
constexpr size_t TAMANHO_MAX_DIA = 200000;     // um dia maior que isso não vai inteiro ao Drive
constexpr size_t EVENTOS_MAX = 48000;          // bytes do arquivo da linha do tempo
constexpr uint16_t ESPERA_DRIVE_MS = 45000;
constexpr uint8_t DIAS_POR_ENVIO = 7;
constexpr uint32_t FORA_DO_AR_S = 2 * 3600;    // só vira evento depois de 2 h sem resposta
constexpr uint16_t SEM_BATERIA_mV = 2500;        // abaixo disso é o divisor não ligado, não a bateria
const char* const ARQUIVO_EVENTOS = "/eventos.csv";

SPIClass spiCartao(HSPI);
fs::FS* arquivos = &LittleFS;
bool temArquivos = false, noCartao = false, falhaDeGravacao = false;
const Central* radio = nullptr;
uint32_t ultimoMinuto = UINT32_MAX, ultimoDiaLimpo = 0;
uint32_t ultimaGravacao = UINT32_MAX;  // o intervalo (de 10 ou 30 min) já gravado
char erroDrive[64] = "";

// Estado anterior de cada módulo do Wi-Fi, para achar o que mudou (linha do tempo)
int16_t setorAntes[MAX_REDE];
char estadoAntes[MAX_REDE][12];
bool foraAvisado[MAX_REDE], fracaAvisada[MAX_REDE], defeitoAvisado[MAX_REDE], conhecido[MAX_REDE];

// ------------------------------------------------------------- datas

int32_t fuso() { return comum::config().fuso_min; }
uint32_t diaDe(uint32_t utc) { return static_cast<uint32_t>((static_cast<int64_t>(utc) + fuso() * 60) / 86400); }
uint16_t minutoDe(uint32_t utc) { return static_cast<uint16_t>((static_cast<int64_t>(utc) + fuso() * 60) % 86400 / 60); }
uint32_t inicioDoDia(uint32_t dia) { return static_cast<uint32_t>(static_cast<int64_t>(dia) * 86400 - fuso() * 60); }
void dataDoDia(uint32_t dia, char saida[11]) {
  char iso[20];
  isoLocal(dia * 86400, 0, iso);
  memcpy(saida, iso, 10);
  saida[10] = 0;
}
void caminhoDoDia(uint32_t dia, char saida[20]) {
  char d[11];
  dataDoDia(dia, d);
  snprintf(saida, 20, "/d/%.4s%.2s%.2s.csv", d, d + 5, d + 8);
}
bool diaDoNome(const char* nome, uint32_t& dia) {
  const char* base = strrchr(nome, '/');
  base = base ? base + 1 : nome;
  int a, m, d;
  if (sscanf(base, "%4d%2d%2d", &a, &m, &d) != 3 || a < 2024 || m < 1 || m > 12 || d < 1 || d > 31) return false;
  dia = static_cast<uint32_t>(diasDesde1970(a, m, d));
  return true;
}
uint16_t intervaloMin() { return noCartao ? 10 : 30; }

// ------------------------------------------------------------- arquivos

void acrescentar(const char* caminho, const char* linha) {
  if (!temArquivos || !linha[0]) return;
  File f = arquivos->open(caminho, FILE_APPEND);
  if (!f) {
    falhaDeGravacao = true;
    return;
  }
  falhaDeGravacao = f.println(linha) == 0;
  f.close();
}

bool lerLinha(File& f, char* linha, size_t tamanho) {
  if (!f.available()) return false;
  const size_t n = f.readBytesUntil('\n', linha, tamanho - 1);
  linha[n] = 0;
  if (n && linha[n - 1] == '\r') linha[n - 1] = 0;
  return true;
}

std::vector<uint32_t> diasGuardados() {
  std::vector<uint32_t> dias;
  File pasta = arquivos->open("/d");
  if (!pasta || !pasta.isDirectory()) return dias;
  for (File f = pasta.openNextFile(); f; f = pasta.openNextFile()) {
    uint32_t dia;
    if (diaDoNome(f.name(), dia)) dias.push_back(dia);
    f.close();
  }
  pasta.close();
  std::sort(dias.begin(), dias.end());
  return dias;
}

uint32_t diaEnviado() {
  Preferences p;
  p.begin("registro", true);
  const uint32_t d = p.getULong("driveDia", 0);
  p.end();
  return d;
}

int usoPct() {
  if (noCartao || !temArquivos) return -1;
  const size_t total = LittleFS.totalBytes();
  return total ? static_cast<int>(LittleFS.usedBytes() * 100 / total) : -1;
}

// Memória quase cheia (ou dias velhos no cartão): apaga os mais antigos que já foram ao Drive.
void abrirEspaco(uint32_t hoje) {
  const uint32_t enviadoAte = comum::config().nuvem ? diaEnviado() : UINT32_MAX;
  for (uint32_t dia : diasGuardados()) {
    if (dia >= hoje) break;
    if (noCartao) {
      if (dia + DIAS_NO_CARTAO >= hoje) break;
    } else if (usoPct() <= (dia + 60 < hoje ? USO_ALVO_PCT : USO_LIMPAR_PCT)) {
      break;
    }
    if (dia > enviadoAte && dia + 60 >= hoje) continue;  // ainda não foi para o Drive
    char c[20];
    caminhoDoDia(dia, c);
    arquivos->remove(c);
  }
}

// ------------------------------------------------------------- linha do tempo

void cortarEventos() {
  File f = arquivos->open(ARQUIVO_EVENTOS, FILE_READ);
  if (!f) return;
  if (f.size() <= EVENTOS_MAX) {
    f.close();
    return;
  }
  f.seek(f.size() - EVENTOS_MAX / 2);
  char linha[160];
  lerLinha(f, linha, sizeof(linha));  // a primeira pode estar cortada
  std::vector<String> resto;
  while (lerLinha(f, linha, sizeof(linha))) resto.push_back(linha);
  f.close();
  File g = arquivos->open(ARQUIVO_EVENTOS, FILE_WRITE);
  for (const String& l : resto) g.println(l);
  g.close();
}

// ------------------------------------------------------------- o que gravar de cada módulo

String nomeDe(const ModuloRede& m) { return m.nome[0] ? String(m.nome) : String(m.host); }

size_t valoresDoWifi(TipoModulo tipo, JsonDocument& e, Valor* v) {
  size_t n = 0;
  auto add = [&](const char* serie, JsonVariantConst x) {
    if (x.is<float>() || x.is<int>()) v[n++] = Valor{serie, x.as<float>()};
  };
  switch (tipo) {
    case TipoModulo::JoaoDeBarro:
      if (e["leitura"]["falha"].isNull()) add("umidade", e["leitura"]["umidade"]);  // fio solto não é leitura
      if ((e["leitura"]["bateria_mV"] | 0) >= SEM_BATERIA_mV) add("bateria_mv", e["leitura"]["bateria_mV"]);
      break;
    case TipoModulo::BemTeVi: {
      JsonVariantConst c = e["clima"];
      add("temperatura", c["temperatura"]);
      add("umidade", c["umidade"]);
      add("pressao", c["pressao"]);
      add("luz", c["luz"]);
      add("chuva", c["chuva_hoje_mm"]);
      add("vento", c["vento_ms"]);
      add("rajada", c["rajada_ms"]);
      break;
    }
    case TipoModulo::Sabia:
    case TipoModulo::SabiaLite: {
      v[n++] = Valor{"setor", e["atual"].isNull() ? 0.0f : static_cast<float>(e["atual"]["setor"] | 0)};
      JsonVariantConst c = e["clima"];
      add("temperatura", c["tempC"]);
      add("umidade", c["umidadePct"]);
      add("chuva", c["chuvaHojeMm"]);
      add("vento", c["ventoMs"]);
      break;
    }
    default:
      break;
  }
  return n;
}

void gravarTudo(uint32_t agora) {
  char caminho[20], linha[256];
  caminhoDoDia(diaDe(agora), caminho);
  const uint16_t minuto = minutoDe(agora);
  Valor v[10];
  bool gravado[MAX_REDE] = {};  // quem já entrou pelo Wi-Fi nesta vez
  for (size_t i = 0; i < MAX_REDE; i++) {
    ModuloRede m;
    uint32_t vistoHa;
    if (!moduloCopia(i, m, vistoHa)) continue;
    // Dado velho não entra. O João-de-Barro dorme entre as leituras; os outros ficam sempre ligados.
    if (vistoHa > (m.tipo == TipoModulo::JoaoDeBarro ? 3600u : 600u)) continue;
    JsonDocument e;
    if (deserializeJson(e, moduloEstadoBruto(i))) continue;
    const size_t n = valoresDoWifi(m.tipo, e, v);
    if (n && montarLinha(linha, sizeof(linha), minuto, m.host, v, n)) {
      acrescentar(caminho, linha);
      gravado[i] = true;
    }
  }
  if (!radio) return;
  for (size_t i = 0; i < radio->quantos(); i++) {
    const Modulo& r = *radio->modulo(i);
    if (!radio->noAr(r, agora, r.tipo == comum::TipoMensagem::Rega ? 600 : 3600)) continue;
    const int w = moduloDoRadioExistente(tipoDoRadio(r.tipo), r.id);
    if (w >= 0 && gravado[w]) continue;  // o mesmo módulo já entrou pelo Wi-Fi
    char nome[TAMANHO_HOST];
    size_t n = 0;
    switch (r.tipo) {
      case comum::TipoMensagem::Solo:
        snprintf(nome, sizeof(nome), "radio-solo-%u", r.id);
        if (r.solo.umidade1_x10 != comum::SEM_VALOR && !(r.solo.avisos & 4)) v[n++] = Valor{"umidade", r.solo.umidade1_x10 / 10.0f};
        if (r.solo.bateria_mV >= SEM_BATERIA_mV) v[n++] = Valor{"bateria_mv", static_cast<float>(r.solo.bateria_mV)};
        break;
      case comum::TipoMensagem::Clima: {
        snprintf(nome, sizeof(nome), "radio-clima-%u", r.id);
        auto por = [&v, &n](const char* serie, uint16_t x10, bool tem) {
          if (tem && x10 != comum::SEM_VALOR) v[n++] = Valor{serie, x10 / 10.0f};
        };
        if (r.temClima && r.clima.temperatura_x10 != comum::SEM_TEMPERATURA)
          v[n++] = Valor{"temperatura", r.clima.temperatura_x10 / 10.0f};
        por("umidade", r.clima.umidade_x10, r.temClima);
        por("pressao", r.clima.pressao_x10, r.temClima);
        por("chuva", r.clima.chuva_x10, r.temClima);
        por("vento", r.vento.vento_x10, r.temVento);
        por("rajada", r.vento.rajada_x10, r.temVento);
        break;
      }
      case comum::TipoMensagem::Rega:
        snprintf(nome, sizeof(nome), "radio-rega-%u", r.id);
        v[n++] = Valor{"setor", static_cast<float>(r.rega.setor)};
        break;
      default:
        continue;
    }
    // Na lista, grava com o nome de lá (o do Wi-Fi, se for o mesmo módulo): um histórico só.
    ModuloRede m;
    uint32_t vistoHa;
    if (w >= 0 && moduloCopia(w, m, vistoHa)) strlcpy(nome, m.host, sizeof(nome));
    if (n && montarLinha(linha, sizeof(linha), minuto, nome, v, n)) acrescentar(caminho, linha);
  }
}

// Compara com a última vez e anota na linha do tempo o que mudou.
void acharEventos() {
  static const char* const ESTADOS[][2] = {{"encharcado", "Encharcado"}, {"ideal", "Ideal"}, {"atencao", "Atenção"}, {"critico", "Crítico"}};
  for (size_t i = 0; i < MAX_REDE; i++) {
    ModuloRede m;
    uint32_t vistoHa;
    if (!moduloCopia(i, m, vistoHa)) {
      conhecido[i] = false;
      continue;
    }
    const String nome = nomeDe(m);
    char texto[96];
    if (!conhecido[i]) {  // primeira vez desde que o Ninho ligou: só guarda como está
      conhecido[i] = true;
      setorAntes[i] = -1;
      estadoAntes[i][0] = 0;
      foraAvisado[i] = fracaAvisada[i] = defeitoAvisado[i] = false;
    }
    if (vistoHa != UINT32_MAX && vistoHa > FORA_DO_AR_S && !foraAvisado[i]) {
      foraAvisado[i] = true;
      registrarEvento(m.host, (nome + " parou de responder").c_str());
    } else if (vistoHa < 600 && foraAvisado[i]) {
      foraAvisado[i] = false;
      registrarEvento(m.host, (nome + " voltou a responder").c_str());
    }
    if (vistoHa > 600) continue;
    JsonDocument e;
    if (deserializeJson(e, moduloEstadoBruto(i))) continue;
    if (m.tipo == TipoModulo::Sabia || m.tipo == TipoModulo::SabiaLite) {
      const int16_t setor = e["atual"].isNull() ? 0 : static_cast<int16_t>(e["atual"]["setor"] | 0);
      if (setorAntes[i] >= 0 && setor != setorAntes[i]) {
        if (setorAntes[i] > 0) {
          snprintf(texto, sizeof(texto), "%s: setor %d parou", nome.c_str(), setorAntes[i]);
          registrarEvento(m.host, texto);
        }
        if (setor > 0) {
          snprintf(texto, sizeof(texto), "%s: setor %d começou a regar (%d min)", nome.c_str(), setor,
                   static_cast<int>((e["atual"]["duracaoS"] | 0) / 60));
          registrarEvento(m.host, texto);
        }
      }
      setorAntes[i] = setor;
      if (!e["retomada"].isNull() && !fracaAvisada[i]) {  // reaproveita a marca: aviso de queda de energia
        fracaAvisada[i] = true;
        registrarEvento(m.host, (nome + ": faltou energia, esperando para retomar a rega").c_str());
      } else if (e["retomada"].isNull()) {
        fracaAvisada[i] = false;
      }
    } else if (m.tipo == TipoModulo::JoaoDeBarro) {
      const bool defeito = !e["leitura"]["falha"].isNull();
      if (defeito && !defeitoAvisado[i]) registrarEvento(m.host, (nome + ": sensor de umidade com defeito (confira o fio)").c_str());
      defeitoAvisado[i] = defeito;
      const char* estado = defeito ? "" : e["leitura"]["estado"] | "";
      if (estado[0] && estadoAntes[i][0] && strcmp(estado, estadoAntes[i]) != 0) {
        const char* bonito = estado;
        for (auto& par : ESTADOS)
          if (!strcmp(par[0], estado)) bonito = par[1];
        snprintf(texto, sizeof(texto), "%s: solo ficou %s (%.0f%%)", nome.c_str(), bonito,
                 static_cast<double>(e["leitura"]["umidade"] | 0.0f));
        registrarEvento(m.host, texto);
      }
      if (estado[0]) strlcpy(estadoAntes[i], estado, sizeof(estadoAntes[i]));
      const bool fraca = !strcmp(e["leitura"]["bateria"] | "", "fraca") && (e["leitura"]["bateria_mV"] | 4000) >= SEM_BATERIA_mV;
      if (fraca && !fracaAvisada[i]) registrarEvento(m.host, (nome + ": bateria fraca").c_str());
      fracaAvisada[i] = fraca;
    }
  }
}

// ------------------------------------------------------------- rotas

// GET /api/eventos?n=150 (os últimos) ou ?desde=AAAA-MM-DD&ate=AAAA-MM-DD (o período, até 1500)
void tratarEventos() {
  WebServer& srv = comum::servidor();
  const String desde = srv.arg("desde"), ate = srv.arg("ate");
  const bool periodo = desde.length() == 10 && ate.length() == 10;
  const int n = periodo ? 1500 : constrain(srv.arg("n").toInt() ?: 100, 1, 300);
  std::vector<String> linhas;
  File f = arquivos->open(ARQUIVO_EVENTOS, FILE_READ);
  if (f) {
    char linha[160];
    while (lerLinha(f, linha, sizeof(linha))) {
      if (periodo && (strncmp(linha, desde.c_str(), 10) < 0 || strncmp(linha, ate.c_str(), 10) > 0)) continue;
      linhas.push_back(linha);
      if (linhas.size() > static_cast<size_t>(n)) linhas.erase(linhas.begin());
    }
    f.close();
  }
  JsonDocument doc;
  JsonArray lista = doc["eventos"].to<JsonArray>();
  for (auto it = linhas.rbegin(); it != linhas.rend(); ++it) {  // o mais novo primeiro
    const int a = it->indexOf(';'), b = it->indexOf(';', a + 1);
    if (a < 0 || b < 0) continue;
    JsonArray l = lista.add<JsonArray>();
    l.add(it->substring(0, a));
    l.add(it->substring(a + 1, b));
    l.add(it->substring(b + 1));
  }
  comum::responderJson(200, doc);
}

// "AAAA-MM-DD" -> dia (o mesmo número de diaDe). false se não for uma data.
static bool diaDaData(const String& texto, uint32_t& dia) {
  int a, m, d;
  if (texto.length() != 10 || sscanf(texto.c_str(), "%4d-%2d-%2d", &a, &m, &d) != 3 || m < 1 || m > 12 || d < 1 || d > 31) return false;
  dia = static_cast<uint32_t>(diasDesde1970(a, m, d));
  return true;
}

// Mínimo, máximo e média de cada série de cada módulo, um dia por vez.
// GET /api/relatorio?dias=7 (os últimos) ou ?desde=AAAA-MM-DD&ate=AAAA-MM-DD (até 62 dias).
void tratarRelatorio() {
  if (!comum::horaValida()) return comum::erro(400, "o Ninho ainda está sem hora certa");
  WebServer& srv = comum::servidor();
  const uint32_t hoje = diaDe(comum::agora());
  uint32_t primeiro, ultimo;
  if (diaDaData(srv.arg("desde"), primeiro) && diaDaData(srv.arg("ate"), ultimo)) {
    if (ultimo > hoje) ultimo = hoje;
    if (ultimo < primeiro) return comum::erro(400, "o fim do periodo vem antes do comeco");
    if (ultimo - primeiro > 61) return comum::erro(400, "o periodo pode ter no maximo 62 dias");
  } else {
    const int dias = constrain(srv.arg("dias").toInt() ?: 7, 1, 62);
    ultimo = hoje;
    primeiro = hoje - dias + 1;
  }
  JsonDocument doc;
  JsonArray lista = doc["dias"].to<JsonArray>();
  char caminho[20], linha[256], modulo[40];
  for (uint32_t dia = primeiro; dia <= ultimo; dia++) {
    std::map<String, Resumo> resumos;  // "modulo|serie"
    caminhoDoDia(dia, caminho);
    File f = arquivos->open(caminho, FILE_READ);
    if (f) {
      while (lerLinha(f, linha, sizeof(linha))) {
        uint16_t minuto;
        if (!lerCabecaLinha(linha, minuto, modulo, sizeof(modulo))) continue;
        for (char* p = strchr(linha + 6, ';'); p; p = strchr(p + 1, ';')) {
          char* igual = strchr(p, '=');
          if (!igual) continue;
          char* fim = strchr(p + 1, ';');
          if (fim && fim < igual) continue;
          resumos[String(modulo) + "|" + String(p + 1).substring(0, igual - p - 1)].somar(strtof(igual + 1, nullptr));
        }
      }
      f.close();
    }
    JsonObject d = lista.add<JsonObject>();
    char data[11];
    dataDoDia(dia, data);
    d["dia"] = data;
    JsonObject ms = d["modulos"].to<JsonObject>();
    for (const auto& r : resumos) {
      const int bar = r.first.indexOf('|');
      JsonArray v = ms[r.first.substring(0, bar)][r.first.substring(bar + 1)].to<JsonArray>();
      v.add(serialized(String(r.second.minimo, 1)));
      v.add(serialized(String(r.second.maximo, 1)));
      v.add(serialized(String(r.second.media(), 1)));
      v.add(r.second.n);
    }
  }
  doc["intervalo_min"] = intervaloMin();
  comum::responderJson(200, doc);
}

void tratarCsv() {
  const int dias = constrain(comum::servidor().arg("dias").toInt() ?: 7, 1, 400);
  WebServer& s = comum::servidor();
  s.sendHeader("Content-Disposition", "attachment; filename=ninho-registro.csv");
  s.setContentLength(CONTENT_LENGTH_UNKNOWN);
  s.send(200, "text/csv; charset=utf-8", "dia;hora;modulo;valores\n");
  const uint32_t hoje = comum::horaValida() ? diaDe(comum::agora()) : 0;
  char linha[256], data[11], caminho[20];
  for (uint32_t dia : diasGuardados()) {
    if (dia + dias <= hoje) continue;
    caminhoDoDia(dia, caminho);
    dataDoDia(dia, data);
    File f = arquivos->open(caminho, FILE_READ);
    while (f && lerLinha(f, linha, sizeof(linha))) s.sendContent(String(data) + ";" + linha + "\n");
    if (f) f.close();
  }
  s.sendContent("");
}

// ------------------------------------------------------------- Drive (igual ao Sabiá e ao Bem-te-vi)

enum class LeituraDia { Ok, Pular, Depois };  // Depois = falhou agora (memória): tenta de novo

LeituraDia lerDia(uint32_t dia, String& conteudo) {
  conteudo = "";
  char c[20];
  caminhoDoDia(dia, c);
  File f = arquivos->open(c, FILE_READ);
  if (!f) return LeituraDia::Depois;
  const size_t tamanho = f.size();
  if (!tamanho || tamanho > TAMANHO_MAX_DIA) {  // vazio ou grande demais: não vai nunca
    f.close();
    return LeituraDia::Pular;
  }
  if (!conteudo.reserve(tamanho + 1)) {
    f.close();
    return LeituraDia::Depois;
  }
  char bloco[257];
  while (f.available()) {
    const size_t n = f.readBytes(bloco, sizeof(bloco) - 1);
    if (!n) break;
    bloco[n] = 0;
    conteudo += bloco;
  }
  const bool parou = f.available();  // a leitura falhou no meio
  f.close();
  return !parou && conteudo.length() ? LeituraDia::Ok : LeituraDia::Depois;
}

bool transmitir(uint32_t dia, const String& conteudo) {
  const String url = comum::config().nuvem_url;
  char data[11];
  dataDoDia(dia, data);
  const String destino = url + (url.indexOf('?') < 0 ? "?dia=" : "&dia=") + data + comum::identificacaoNuvem("ninho");
  String confirmacao, resposta;
  int codigo;
  {
    WiFiClientSecure cliente;
    cliente.setInsecure();  // o ESP não guarda as autoridades do Google
    HTTPClient http;
    http.setFollowRedirects(HTTPC_DISABLE_FOLLOW_REDIRECTS);
    http.setTimeout(ESPERA_DRIVE_MS);
    if (!http.begin(cliente, destino)) {
      snprintf(erroDrive, sizeof(erroDrive), "endereco invalido");
      return false;
    }
    http.addHeader("Content-Type", "text/plain; charset=utf-8");
    codigo = http.POST(conteudo);
    if (codigo == 302 || codigo == 303) confirmacao = http.getLocation();
    else if (codigo > 0) resposta = http.getString();
    http.end();
  }
  if (confirmacao.length()) {
    WiFiClientSecure cliente;
    cliente.setInsecure();
    HTTPClient http;
    http.setTimeout(ESPERA_DRIVE_MS);
    if (!http.begin(cliente, confirmacao)) {
      snprintf(erroDrive, sizeof(erroDrive), "endereco de confirmacao invalido");
      return false;
    }
    codigo = http.GET();
    if (codigo > 0) resposta = http.getString();
    http.end();
  }
  if (codigo != 200) {
    snprintf(erroDrive, sizeof(erroDrive), "sem resposta do Drive (codigo %d)", codigo);
    return false;
  }
  if (resposta.indexOf("\"ok\":true") < 0) {
    snprintf(erroDrive, sizeof(erroDrive), "o script nao confirmou o envio");
    return false;
  }
  erroDrive[0] = 0;
  return true;
}

// ------------------------------------------------------------- mapa do sítio
// /mapa.json: {"pontos": {"joaodebarro": [x%, y%], ...}}; /mapa.jpg: a foto de fundo (opcional).

constexpr size_t MAPA_JSON_MAX = 4096;
const char* const ARQUIVO_MAPA = "/mapa.json";
const char* const FOTO_MAPA = "/mapa.jpg";
const char* const FOTO_TEMPORARIA = "/mapa.tmp";
File fotoRecebendo;
bool fotoGrande = false;

size_t fotoMaxima() { return noCartao ? 400000 : 70000; }

void tratarMapaGet() {
  File f = temArquivos ? arquivos->open(ARQUIVO_MAPA, FILE_READ) : File();
  String corpo = "{}";
  if (f && f.size() <= MAPA_JSON_MAX) corpo = f.readString();
  if (f) f.close();
  JsonDocument doc;
  if (deserializeJson(doc, corpo)) doc.to<JsonObject>();
  doc["foto"] = temArquivos && arquivos->exists(FOTO_MAPA);
  doc["foto_max"] = fotoMaxima();
  comum::responderJson(200, doc);
}

void tratarMapaPost() {
  if (!comum::autorizado()) return;
  JsonDocument doc;
  if (!comum::lerCorpo(doc)) return;
  if (!temArquivos) return comum::erro(500, "sem memória para guardar");
  JsonDocument limpo;
  JsonObject pontos = limpo["pontos"].to<JsonObject>();
  for (JsonPairConst p : doc["pontos"].as<JsonObjectConst>()) {
    if (pontos.size() >= 60) break;
    const float x = p.value()[0] | -1.0f, y = p.value()[1] | -1.0f;
    if (x < 0 || x > 100 || y < 0 || y > 100 || strlen(p.key().c_str()) > 39) continue;
    JsonArray a = pontos[p.key().c_str()].to<JsonArray>();
    a.add(roundf(x * 10) / 10);
    a.add(roundf(y * 10) / 10);
  }
  File f = arquivos->open(ARQUIVO_MAPA, FILE_WRITE);
  if (!f) return comum::erro(500, "não gravou");
  serializeJson(limpo, f);
  f.close();
  comum::responderOk();
}

void tratarFotoGet() {
  File f = temArquivos ? arquivos->open(FOTO_MAPA, FILE_READ) : File();
  if (!f) return comum::erro(404, "sem foto");
  comum::servidor().sendHeader("Cache-Control", "max-age=86400");
  comum::servidor().streamFile(f, "image/jpeg");
  f.close();
}

// A foto chega num arquivo temporário; só vira a foto do mapa depois de conferir a senha.
void receberFoto() {
  HTTPUpload& u = comum::servidor().upload();
  if (!temArquivos) return;
  if (u.status == UPLOAD_FILE_START) {
    fotoGrande = false;
    if (comum::autorizadoSemResponder()) fotoRecebendo = arquivos->open(FOTO_TEMPORARIA, FILE_WRITE);
  } else if (u.status == UPLOAD_FILE_WRITE && fotoRecebendo) {
    if (fotoRecebendo.size() + u.currentSize > fotoMaxima()) fotoGrande = true;
    else fotoRecebendo.write(u.buf, u.currentSize);
  } else if ((u.status == UPLOAD_FILE_END || u.status == UPLOAD_FILE_ABORTED) && fotoRecebendo) {
    fotoRecebendo.close();
  }
}

void terminarFoto() {
  if (!comum::autorizado()) {
    if (temArquivos) arquivos->remove(FOTO_TEMPORARIA);
    return;
  }
  if (!temArquivos) return comum::erro(500, "sem memória para guardar");
  if (fotoGrande) {
    arquivos->remove(FOTO_TEMPORARIA);
    return comum::erro(400, "a foto é grande demais");
  }
  arquivos->remove(FOTO_MAPA);
  if (!arquivos->rename(FOTO_TEMPORARIA, FOTO_MAPA)) return comum::erro(500, "não gravou a foto");
  comum::responderOk();
}

// ---- Mapa do sítio (guia Solo): imagem de satélite, talhões e a posição de cada módulo.
// GET /api/sitio -> {vista:[lat,lng,zoom], talhoes:[{id,nome,pontos:[[lat,lng]...],sensores:[id...]}],
//                    modulos:{chave:[lat,lng]}}; POST /api/sitio com o mesmo (pede a senha).
const char* const ARQUIVO_SITIO = "/sitio.json";
constexpr size_t SITIO_MAX_TALHOES = 40, SITIO_MAX_PONTOS = 60, SITIO_MAX_MODULOS = 60;

bool coordenadaValida(JsonVariantConst p) {
  const double lat = p[0] | 999.0, lng = p[1] | 999.0;
  return lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180;
}
double arredondar6(double v) { return round(v * 1e6) / 1e6; }

void tratarSitioGet() {
  File f = temArquivos ? arquivos->open(ARQUIVO_SITIO, FILE_READ) : File();
  JsonDocument doc;
  if (!f || deserializeJson(doc, f)) doc.to<JsonObject>();
  if (f) f.close();
  comum::responderJson(200, doc);
}

void tratarSitioPost() {
  if (!comum::autorizado()) return;
  JsonDocument doc;
  if (!comum::lerCorpo(doc)) return;
  if (!temArquivos) return comum::erro(500, "sem memória para guardar");
  JsonDocument limpo;
  JsonVariantConst v = doc["vista"];
  if (coordenadaValida(v)) {
    JsonArray a = limpo["vista"].to<JsonArray>();
    a.add(arredondar6(v[0].as<double>())); a.add(arredondar6(v[1].as<double>()));
    a.add(constrain(v[2] | 16, 3, 20));
  }
  JsonArray talhoes = limpo["talhoes"].to<JsonArray>();
  for (JsonObjectConst t : doc["talhoes"].as<JsonArrayConst>()) {
    if (talhoes.size() >= SITIO_MAX_TALHOES) break;
    JsonArrayConst pts = t["pontos"];
    if (pts.size() < 3) continue;
    JsonObject n = talhoes.add<JsonObject>();
    n["id"] = String(t["id"] | "").substring(0, 12);
    n["nome"] = String(t["nome"] | "Talhão").substring(0, 40);
    JsonArray np = n["pontos"].to<JsonArray>();
    for (JsonVariantConst p : pts) {
      if (np.size() >= SITIO_MAX_PONTOS) break;
      if (!coordenadaValida(p)) continue;
      JsonArray c = np.add<JsonArray>();
      c.add(arredondar6(p[0].as<double>())); c.add(arredondar6(p[1].as<double>()));
    }
    JsonArray ns = n["sensores"].to<JsonArray>();
    for (JsonVariantConst s : t["sensores"].as<JsonArrayConst>()) {
      if (ns.size() >= 16) break;
      ns.add(s.is<const char*>() ? String(s.as<const char*>()).substring(0, 39) : String(s.as<long>()));
    }
  }
  JsonObject mods = limpo["modulos"].to<JsonObject>();
  for (JsonPairConst p : doc["modulos"].as<JsonObjectConst>()) {
    if (mods.size() >= SITIO_MAX_MODULOS) break;
    if (!coordenadaValida(p.value()) || strlen(p.key().c_str()) > 39) continue;
    JsonArray c = mods[p.key().c_str()].to<JsonArray>();
    c.add(arredondar6(p.value()[0].as<double>())); c.add(arredondar6(p.value()[1].as<double>()));
  }
  File f = arquivos->open(ARQUIVO_SITIO, FILE_WRITE);
  if (!f) return comum::erro(500, "não gravou");
  serializeJson(limpo, f);
  f.close();
  comum::responderOk();
}

}  // namespace

void registrarEvento(const char* modulo, const char* texto) {
  Serial.printf("[ninho] evento: %s\n", texto);
  if (!temArquivos || !comum::horaValida()) return;
  char quando[20], linha[192];
  isoLocal(comum::agora(), fuso(), quando);
  quando[10] = ' ';
  quando[16] = 0;  // "AAAA-MM-DD HH:MM"
  snprintf(linha, sizeof(linha), "%s;%s;%s", quando, modulo, texto);
  acrescentar(ARQUIVO_EVENTOS, linha);
  cortarEventos();
}

void registroIniciar(const Central& r) {
  radio = &r;
  spiCartao.begin(PINO_SD_SCK, PINO_SD_MISO, PINO_SD_MOSI, PINO_SD_CS);
  if (SD.begin(PINO_SD_CS, spiCartao, 10000000) && SD.cardType() != CARD_NONE) {
    arquivos = &SD;
    noCartao = true;
  } else {
    SD.end();
    arquivos = &LittleFS;
    noCartao = false;
  }
  temArquivos = noCartao || LittleFS.begin(true);
  if (temArquivos && !arquivos->exists("/d")) arquivos->mkdir("/d");
  Serial.printf("[ninho] registro %s\n", !temArquivos ? "sem memoria" : noCartao ? "no cartao SD" : "na memoria da placa");
}

void registroTick() {
  if (!temArquivos || !comum::horaValida()) return;
  const uint32_t agora = comum::agora();
  const uint32_t minuto = agora / 60;
  if (minuto == ultimoMinuto) return;
  ultimoMinuto = minuto;
  acharEventos();
  // Uma vez por intervalo (de 10 ou 30 min), mesmo que o programa esteja ocupado no minuto exato
  const uint32_t vez = (diaDe(agora) * 1440 + minutoDe(agora)) / intervaloMin();
  if (ultimaGravacao != UINT32_MAX && vez != ultimaGravacao) gravarTudo(agora);
  ultimaGravacao = vez;
  const uint32_t hoje = diaDe(agora);
  if (hoje != ultimoDiaLimpo) {
    ultimoDiaLimpo = hoje;
    abrirEspaco(hoje);
  }
}

void registroEstado(JsonObject e) {
  JsonObject r = e["registro"].to<JsonObject>();
  r["ok"] = temArquivos && !falhaDeGravacao;
  r["cartao"] = noCartao;
  const int uso = usoPct();
  if (uso >= 0) r["uso_pct"] = uso;
  r["intervalo_min"] = intervaloMin();
  if (erroDrive[0]) r["erro_drive"] = erroDrive;
}

// Raios: quem guarda cada raio é o Bem-te-vi (src/registro.cpp de lá). O Ninho pede a ele
// na hora, pelo Wi-Fi, em vez de guardar uma cópia. `i` = o módulo; -1 = o primeiro Bem-te-vi.
static void historicoDoBemTeVi(int i, const char* serie, uint32_t desde, uint32_t ate, JsonArray pontos) {
  IPAddress ip;
  TipoModulo tipo = TipoModulo::Outro;
  for (size_t k = 0; k < MAX_REDE && i < 0; k++)
    if (moduloAlvo(k, ip, tipo) && tipo == TipoModulo::BemTeVi) i = static_cast<int>(k);
  if (i < 0 || !moduloAlvo(static_cast<size_t>(i), ip, tipo) || tipo != TipoModulo::BemTeVi) return;
  HTTPClient http;
  http.setConnectTimeout(1500);
  http.setTimeout(4000);
  char url[120];
  snprintf(url, sizeof(url), "http://%s/api/historico?serie=%s&desde=%lu&ate=%lu", ip.toString().c_str(), serie,
           static_cast<unsigned long>(desde), static_cast<unsigned long>(ate));
  if (!http.begin(url)) return;
  if (http.GET() == 200) {
    JsonDocument doc;
    if (!deserializeJson(doc, http.getStream()))
      for (JsonVariantConst p : doc["pontos"].as<JsonArrayConst>()) pontos.add(p);
  }
  http.end();
}

static bool ehSerieDeRaio(const char* campo) {
  return !strcmp(campo, "raio") || !strcmp(campo, "raios") || !strcmp(campo, "raio_min");
}

static bool ehSerieDeClima(const char* serie) {
  static const char* const SERIES[] = {"temperatura", "temperatura_min", "umidade", "pressao", "luz", "chuva", "vento", "rajada"};
  for (const char* s : SERIES)
    if (!strcmp(serie, s)) return true;
  return false;
}

void registroHistorico(const char* serie, uint32_t desde, uint32_t ate, JsonArray pontos) {
  if (ate <= desde) return;
  if (ehSerieDeRaio(serie)) return historicoDoBemTeVi(-1, serie, desde, ate, pontos);  // guia Clima
  if (const char* p = strchr(serie, '.')) {  // guia Gráficos: "<host>.raios" de um Bem-te-vi
    if (ehSerieDeRaio(p + 1)) {
      const String host = String(serie).substring(0, p - serie);
      for (size_t k = 0; k < MAX_REDE; k++) {
        ModuloRede m;
        uint32_t v;
        if (moduloCopia(k, m, v) && host == m.host) return historicoDoBemTeVi(static_cast<int>(k), p + 1, desde, ate, pontos);
      }
      return;
    }
  }
  if (!temArquivos) return;
  // Qual módulo e qual série
  String modulo, campo;
  const char* ponto = strchr(serie, '.');
  if (ponto) {
    modulo = String(serie).substring(0, ponto - serie);
    campo = ponto + 1;
  } else if (!strncmp(serie, "solo-w", 6)) {
    ModuloRede m;
    uint32_t v;
    if (!moduloCopia(atoi(serie + 6), m, v)) return;
    modulo = m.host;
    campo = "umidade";
  } else if (!strncmp(serie, "solo-", 5)) {
    modulo = String("radio-solo-") + (serie + 5);
    campo = "umidade";
  } else if (ehSerieDeClima(serie)) {  // a primeira estação (Bem-te-vi no Wi-Fi, só no rádio, senão Sabiá)
    // temperatura_min: o Ninho grava a temperatura de tempos em tempos; a página tira a mínima dela.
    campo = strcmp(serie, "temperatura_min") ? serie : "temperatura";
    for (int volta = 0; volta < 3 && !modulo.length(); volta++)
      for (size_t i = 0; i < MAX_REDE && !modulo.length(); i++) {
        ModuloRede m;
        uint32_t v;
        if (!moduloCopia(i, m, v) || m.tipo != (volta == 2 ? TipoModulo::Sabia : TipoModulo::BemTeVi)) continue;
        if (volta < 2 && soDoRadio(m.host) != (volta == 1)) continue;
        modulo = m.host;
      }
    if (!modulo.length()) return;
  } else {
    return;
  }
  const uint32_t d0 = diaDe(desde), d1 = diaDe(ate);
  const uint32_t porDia = 1440 / intervaloMin();
  const uint32_t pulo = std::max<uint32_t>(1, ((d1 - d0 + 1) * porDia + 799) / 800);  // até ~800 pontos
  // A chuva é gravada como o total do dia até aquela hora; o gráfico quer quanto choveu
  // em cada ponto. Os pontos pulados somam no seguinte, para o total não mudar.
  const bool chuva = campo == "chuva";
  char caminho[20], linha[256];
  uint32_t contador = 0;
  for (uint32_t dia = d0; dia <= d1; dia++) {
    caminhoDoDia(dia, caminho);
    File f = arquivos->open(caminho, FILE_READ);
    if (!f) continue;
    float anterior = 0, somado = 0;
    while (lerLinha(f, linha, sizeof(linha))) {
      uint16_t minuto;
      float v;
      if (!lerValor(linha, modulo.c_str(), campo.c_str(), minuto, v)) continue;
      if (chuva) {
        const float caiu = v >= anterior ? v - anterior : v;  // v menor: o total do dia zerou
        anterior = v;
        somado += caiu;
        v = somado;
      }
      const uint32_t t = inicioDoDia(dia) + minuto * 60u;
      if (t < desde) {
        somado = 0;  // chuva de antes do período não entra
        continue;
      }
      if (t > ate || contador++ % pulo) continue;
      JsonArray p = pontos.add<JsonArray>();
      p.add(t);
      p.add(static_cast<int32_t>(lroundf(v * 10)));
      somado = 0;
    }
    f.close();
  }
}

void registroRotas(WebServer& s) {
  s.on("/api/eventos", HTTP_GET, tratarEventos);
  s.on("/api/relatorio", HTTP_GET, tratarRelatorio);
  s.on("/historico.csv", HTTP_GET, tratarCsv);
  s.on("/api/mapa", HTTP_GET, tratarMapaGet);
  s.on("/api/mapa", HTTP_POST, tratarMapaPost);
  s.on("/mapa.jpg", HTTP_GET, tratarFotoGet);
  s.on("/api/mapa/foto", HTTP_POST, terminarFoto, receberFoto);
  s.on("/api/sitio", HTTP_GET, tratarSitioGet);
  s.on("/api/sitio", HTTP_POST, tratarSitioPost);
}

const char* registroEnviarNuvem() {
  static uint32_t diaQueFalhou = 0, desistidoAte = 0;
  static uint8_t falhasDoDia = 0;
  if (!temArquivos || !comum::horaValida()) return "sem hora certa ainda";
  if (!comum::config().nuvem_url[0]) return "falta o endereco do Apps Script";
  const uint32_t hoje = diaDe(comum::agora());
  const uint32_t enviado = diaEnviado();
  uint8_t mandados = 0;
  String conteudo;
  for (uint32_t dia : diasGuardados()) {
    if (dia <= enviado || dia <= desistidoAte || dia + 60 < hoje || dia >= hoje || mandados >= DIAS_POR_ENVIO) continue;
    const LeituraDia r = lerDia(dia, conteudo);
    if (r == LeituraDia::Depois) {
      if (dia != diaQueFalhou) {
        diaQueFalhou = dia;
        falhasDoDia = 0;
      }
      if (++falhasDoDia <= 5) return "nao deu para ler o registro agora";  // este dia vai na proxima vez
      // Falha sempre: fica de lado até reiniciar, para não segurar os dias seguintes.
      desistidoAte = dia;
      registrarEvento("ninho", "um dia do registro nao pode ser lido e nao foi para o Drive");
      continue;
    }
    if (r == LeituraDia::Pular) continue;
    if (!transmitir(dia, conteudo)) return erroDrive;
    mandados++;
    Preferences p;
    p.begin("registro", false);
    p.putULong("driveDia", dia);
    p.end();
  }
  // Hoje até agora, sem marcar como enviado (amanhã vai inteiro e o script troca as linhas)
  if (mandados < DIAS_POR_ENVIO && lerDia(hoje, conteudo) == LeituraDia::Ok && !transmitir(hoje, conteudo)) return erroDrive;
  return nullptr;
}

}  // namespace ninho
