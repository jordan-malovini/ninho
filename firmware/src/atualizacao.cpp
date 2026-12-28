#include "atualizacao.h"

#include <HTTPClient.h>
#include <algorithm>
#include <Update.h>
#include <WiFi.h>
#include <WiFiClientSecure.h>

#include "Base.h"
#include "Rede.h"
#include "acesso.h"
#include "modulos.h"

namespace ninho {

namespace {

// De onde vem o firmware de cada tipo (Releases dos repositórios no GitHub)
struct Origem {
  TipoModulo tipo;
  const char* url;
  const char* rota;  // onde o módulo recebe o arquivo
};
const Origem ORIGENS[] = {
    {TipoModulo::Sabia, "https://github.com/jordan-malovini/sabia/releases/latest/download/firmware.bin", "/api/firmware"},
    {TipoModulo::SabiaLite, "https://github.com/jordan-malovini/sabia-lite/releases/latest/download/firmware.bin", "/api/firmware"},
    {TipoModulo::BemTeVi, "https://github.com/jordan-malovini/bem-te-vi/releases/download/firmware-mais-recente/bem-te-vi-esp32s3-app.bin", "/api/atualizar"},
    {TipoModulo::JoaoDeBarro, "https://github.com/jordan-malovini/joao-de-barro/releases/download/firmware-mais-recente/joao-de-barro-esp32c6-app.bin", "/api/atualizar"},
};
const char* const URL_NINHO = "https://github.com/jordan-malovini/ninho/releases/download/firmware-mais-recente/ninho-esp32s3-app.bin";
constexpr int NINHO = -1;
constexpr size_t MAX_ITENS = MAX_REDE + 1;
constexpr size_t TAMANHO_MINIMO = 100000, TAMANHO_MAXIMO = 0x640000;  // um app de verdade; cada placa confere se cabe nela

struct Item {
  int i = 0;
  char nome[32] = "";
  const char* estado = "na fila";  // na fila, baixando, enviando, esperando, pronto, erro, pulado
  uint8_t pct = 0;
  char erro[64] = "";
};
Item itens[MAX_ITENS];
size_t nItens = 0;
volatile bool ocupado = false;
SemaphoreHandle_t trava = nullptr;

struct Travado {
  Travado() { xSemaphoreTake(trava, portMAX_DELAY); }
  ~Travado() { xSemaphoreGive(trava); }
};

void marcar(Item& it, const char* estado, uint8_t pct = 0, const char* erro = nullptr) {
  Travado t;
  it.estado = estado;
  it.pct = pct;
  if (erro) strlcpy(it.erro, erro, sizeof(it.erro));
}

const Origem* origemDe(TipoModulo t) {
  for (const Origem& o : ORIGENS)
    if (o.tipo == t) return &o;
  return nullptr;
}

// Abre o download no GitHub (segue o redirecionamento para o servidor de arquivos).
bool abrirDownload(HTTPClient& http, WiFiClientSecure& seguro, const char* url, int& tamanho, char* erro) {
  seguro.setInsecure();  // o ESP não guarda as autoridades; o módulo confere a imagem antes de trocar
  http.setFollowRedirects(HTTPC_STRICT_FOLLOW_REDIRECTS);
  http.setTimeout(20000);
  if (!http.begin(seguro, url)) {
    strlcpy(erro, "endereço do GitHub inválido", 64);
    return false;
  }
  const int codigo = http.GET();
  tamanho = http.getSize();
  if (codigo != 200) {
    snprintf(erro, 64, "GitHub respondeu %d", codigo);
    return false;
  }
  if (tamanho < static_cast<int>(TAMANHO_MINIMO) || tamanho > static_cast<int>(TAMANHO_MAXIMO)) {
    snprintf(erro, 64, "arquivo com tamanho estranho (%d)", tamanho);
    return false;
  }
  return true;
}

// Passa o arquivo do GitHub para o módulo como um envio de formulário (multipart), em pedaços.
bool enviarAoModulo(Item& it, const IPAddress& ip, const char* rota, const String& cab, const String& valor, HTTPClient& origem,
                    int tamanho) {
  WiFiClient modulo;
  if (!modulo.connect(ip, 80, 5000)) {
    marcar(it, "erro", 0, "o módulo não atendeu");
    return false;
  }
  const String fronteira = "----ninho" + String(millis());
  const String antes = "--" + fronteira + "\r\nContent-Disposition: form-data; name=\"firmware\"; filename=\"app.bin\"\r\n" +
                       "Content-Type: application/octet-stream\r\n\r\n";
  const String depois = "\r\n--" + fronteira + "--\r\n";
  modulo.printf("POST %s HTTP/1.1\r\nHost: %s\r\nContent-Type: multipart/form-data; boundary=%s\r\nContent-Length: %u\r\n", rota,
                ip.toString().c_str(), fronteira.c_str(), static_cast<unsigned>(antes.length() + tamanho + depois.length()));
  modulo.printf("%s: %s\r\nConnection: close\r\n\r\n", cab.c_str(), valor.c_str());
  modulo.print(antes);
  NetworkClient* fluxo = origem.getStreamPtr();
  uint8_t bloco[2048];
  int falta = tamanho;
  uint32_t parado = millis();
  while (falta > 0) {
    const int n = fluxo->read(bloco, std::min<int>(sizeof(bloco), falta));
    if (n <= 0) {
      if (millis() - parado > 20000) {
        marcar(it, "erro", 0, "o download parou no meio");
        return false;
      }
      delay(5);
      continue;
    }
    parado = millis();
    if (modulo.write(bloco, n) != static_cast<size_t>(n)) {
      marcar(it, "erro", 0, "o módulo parou de receber");
      return false;
    }
    falta -= n;
    marcar(it, "enviando", static_cast<uint8_t>((tamanho - falta) * 100LL / tamanho));
  }
  modulo.print(depois);
  // Resposta do módulo (ele confere a imagem antes de responder)
  const uint32_t inicio = millis();
  while (!modulo.available() && modulo.connected() && millis() - inicio < 30000) delay(20);
  const String linha = modulo.readStringUntil('\n');  // "HTTP/1.1 200 OK"
  const int codigo = linha.length() > 12 ? linha.substring(9, 12).toInt() : 0;
  modulo.stop();
  if (codigo != 200) {
    char e[64];
    snprintf(e, sizeof(e), codigo ? "o módulo recusou (%d)" : "o módulo não confirmou", codigo);
    marcar(it, "erro", 0, e);
    return false;
  }
  return true;
}

// Espera o módulo voltar depois de reiniciar (até 2 min).
bool esperarVoltar(const IPAddress& ip) {
  delay(8000);
  for (int vez = 0; vez < 22; vez++) {
    HTTPClient h;
    h.setConnectTimeout(2000);
    h.setTimeout(3000);
    if (h.begin("http://" + ip.toString() + "/api/estado")) {
      const int c = h.GET();
      h.end();
      if (c == 200) return true;
    }
    delay(5000);
  }
  return false;
}

void atualizarModulo(Item& it) {
  IPAddress ip;
  TipoModulo tipo;
  if (!moduloAlvo(it.i, ip, tipo)) return marcar(it, "erro", 0, "o módulo sumiu da lista");
  const Origem* o = origemDe(tipo);
  if (!o) return marcar(it, "pulado", 0, "tipo sem firmware no GitHub");
  String cab, valor;
  if (!acessoCabecalho(it.i, cab, valor)) return marcar(it, "erro", 0, "guarde a senha dele em Ajustes");
  marcar(it, "baixando");
  WiFiClientSecure seguro;
  HTTPClient http;
  int tamanho = 0;
  char erro[64];
  if (!abrirDownload(http, seguro, o->url, tamanho, erro)) {
    http.end();
    return marcar(it, "erro", 0, erro);
  }
  const bool ok = enviarAoModulo(it, ip, o->rota, cab, valor, http, tamanho);
  http.end();
  if (!ok) return;
  marcar(it, "esperando", 100);
  if (esperarVoltar(ip)) marcar(it, "pronto", 100);
  else marcar(it, "erro", 100, "gravou, mas não voltou em 2 min: confira");
}

// O próprio Ninho: grava na outra partição e reinicia no fim (por último na fila).
void atualizarNinho(Item& it) {
  marcar(it, "baixando");
  WiFiClientSecure seguro;
  HTTPClient http;
  int tamanho = 0;
  char erro[64];
  if (!abrirDownload(http, seguro, URL_NINHO, tamanho, erro)) {
    http.end();
    return marcar(it, "erro", 0, erro);
  }
  if (!Update.begin(tamanho)) {
    http.end();
    return marcar(it, "erro", 0, "sem espaço para o firmware novo");
  }
  NetworkClient* fluxo = http.getStreamPtr();
  uint8_t bloco[2048];
  int falta = tamanho, cheio = 0;
  bool conferido = false;  // o começo do arquivo diz se ele serve nesta placa
  uint32_t parado = millis();
  while (falta > 0) {
    const int n = fluxo->read(bloco + cheio, std::min<int>(sizeof(bloco) - cheio, falta - cheio));
    if (n <= 0) {
      if (millis() - parado > 20000) break;
      delay(5);
      continue;
    }
    parado = millis();
    cheio += n;
    if (!conferido) {
      if (cheio < 4) continue;
      if (!comum::imagemServeNestaPlaca(bloco)) break;
      conferido = true;
    }
    if (Update.write(bloco, cheio) != static_cast<size_t>(cheio)) break;
    falta -= cheio;
    cheio = 0;
    marcar(it, "enviando", static_cast<uint8_t>((tamanho - falta) * 100LL / tamanho));
  }
  http.end();
  if (falta > 0 || !Update.end(true)) {
    Update.abort();
    return marcar(it, "erro", 0, "não gravou: o Ninho continua na versão de antes");
  }
  marcar(it, "pronto", 100);
  Serial.println("[ninho] firmware novo gravado; reiniciando");
  delay(3000);  // dá tempo da página ver "pronto"
  ESP.restart();
}

void tarefa(void*) {
  for (size_t k = 0; k < nItens; k++) {
    if (itens[k].i == NINHO) atualizarNinho(itens[k]);
    else atualizarModulo(itens[k]);
  }
  ocupado = false;
  vTaskDelete(nullptr);
}

void rotaComecar() {
  if (!comum::autorizado()) return;
  if (ocupado) return comum::erro(409, "já está atualizando");
  if (!WiFi.isConnected()) return comum::erro(400, "o Ninho precisa do Wi-Fi com internet");
  JsonDocument doc;
  if (!comum::lerCorpo(doc)) return;
  if (!trava) trava = xSemaphoreCreateMutex();
  nItens = 0;
  for (JsonVariantConst v : doc["modulos"].as<JsonArrayConst>()) {
    const int i = v | -2;
    ModuloRede m;
    uint32_t vistoHa;
    if (i < 0 || nItens >= MAX_ITENS - 1 || !moduloCopia(i, m, vistoHa)) continue;
    Item& it = itens[nItens++];
    it = Item{};
    it.i = i;
    strlcpy(it.nome, m.nome[0] ? m.nome : m.host, sizeof(it.nome));
  }
  if (doc["ninho"] | false) {  // o Ninho por último: ele reinicia no fim
    Item& it = itens[nItens++];
    it = Item{};
    it.i = NINHO;
    strlcpy(it.nome, "Ninho", sizeof(it.nome));
  }
  if (!nItens) return comum::erro(400, "escolha pelo menos um");
  ocupado = true;
  if (xTaskCreatePinnedToCore(tarefa, "atualizar", 12288, nullptr, 1, nullptr, 0) != pdPASS) {
    ocupado = false;
    return comum::erro(500, "não deu para começar");
  }
  comum::responderOk();
}

void rotaAndamento() {
  JsonDocument doc;
  doc["ocupado"] = ocupado;
  JsonArray lista = doc["itens"].to<JsonArray>();
  if (trava) {
    Travado t;
    for (size_t k = 0; k < nItens; k++) {
      JsonObject o = lista.add<JsonObject>();
      o["i"] = itens[k].i;
      o["nome"] = itens[k].nome;
      o["estado"] = itens[k].estado;
      o["pct"] = itens[k].pct;
      if (itens[k].erro[0]) o["erro"] = itens[k].erro;
    }
  }
  comum::responderJson(200, doc);
}

}  // namespace

void atualizacaoRotas(WebServer& s) {
  s.on("/api/atualizar-todos", HTTP_POST, rotaComecar);
  s.on("/api/atualizacoes", HTTP_GET, rotaAndamento);
}

void atualizacaoEstado(JsonObject e) {
  if (ocupado) e["atualizando"] = true;
}

}  // namespace ninho
