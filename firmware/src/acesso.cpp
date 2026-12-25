#include "acesso.h"

#include <ArduinoJson.h>
#include <HTTPClient.h>
#include <Preferences.h>

#include "Base.h"
#include "Hora.h"
#include "configs.h"
#include "modulos.h"

namespace ninho {

volatile bool acessoPedirHora = false;

namespace {

constexpr size_t RESPOSTA_MAXIMA = 32768;

String credencial[MAX_REDE];  // cookie do Sabiá ou token dos outros; só na memória
bool temSenha[MAX_REDE];
SemaphoreHandle_t trava = nullptr;

struct Travado {
  Travado() { xSemaphoreTake(trava, portMAX_DELAY); }
  ~Travado() { xSemaphoreGive(trava); }
};

bool ehSabia(TipoModulo t) { return t == TipoModulo::Sabia || t == TipoModulo::SabiaLite; }

void chave(size_t i, char saida[6]) { snprintf(saida, 6, "s%u", static_cast<unsigned>(i)); }

String senhaGuardada(size_t i) {
  Preferences p;
  if (!p.begin("senhas", true)) return String();
  char k[6];
  chave(i, k);
  String s = p.isKey(k) ? p.getString(k, "") : String();
  p.end();
  return s;
}

void guardarSenha(size_t i, const char* senha) {
  Preferences p;
  if (!p.begin("senhas", false)) return;
  char k[6];
  chave(i, k);
  if (senha && senha[0]) p.putString(k, senha);
  else p.remove(k);
  p.end();
  Travado t;
  temSenha[i] = senha && senha[0];
}

// Uma requisição simples ao módulo. `cabecalho` = "Cookie" ou "X-Token" (vazio = nenhum).
Resposta enviar(const IPAddress& ip, const char* metodo, const char* caminho, const String& corpo,
                const char* cabecalho, const String& valor, String* cookieNovo = nullptr, bool automatico = true) {
  Resposta r;
  HTTPClient http;
  http.setConnectTimeout(2000);
  http.setTimeout(6000);
  if (!http.begin("http://" + ip.toString() + caminho)) {
    r.codigo = -1;
    return r;
  }
  static const char* coletar[] = {"Content-Type", "Set-Cookie"};
  http.collectHeaders(coletar, 2);
  if (cabecalho && cabecalho[0] && valor.length()) http.addHeader(cabecalho, valor);
  if (automatico) http.addHeader("X-Ninho", "1");
  if (corpo.length()) http.addHeader("Content-Type", "application/json");
  r.codigo = corpo.length() ? http.sendRequest(metodo, corpo) : http.sendRequest(metodo);
  if (r.codigo > 0) {
    const int tamanho = http.getSize();
    if (tamanho < 0 || tamanho <= static_cast<int>(RESPOSTA_MAXIMA)) r.corpo = http.getString();
    r.tipo = http.header("Content-Type");
    if (cookieNovo) {
      const String c = http.header("Set-Cookie");
      const int fim = c.indexOf(';');
      *cookieNovo = fim > 0 ? c.substring(0, fim) : c;
    }
  }
  http.end();
  return r;
}

// Entra no módulo com a senha e guarda o cookie/token na memória.
// Devolve 1 = entrou, 0 = senha errada, -1 = não conectou.
int entrar(size_t i, const IPAddress& ip, TipoModulo tipo, const String& senha) {
  JsonDocument doc;
  doc["senha"] = senha;
  String corpo;
  serializeJson(doc, corpo);
  String nova;
  if (ehSabia(tipo)) {
    String cookie;
    const Resposta r = enviar(ip, "POST", "/api/sessao", corpo, "", String(), &cookie);
    if (r.codigo <= 0) return -1;
    if (r.codigo != 200 || !cookie.startsWith("sabia=")) return 0;
    nova = cookie;
  } else {
    const Resposta r = enviar(ip, "POST", "/api/entrar", corpo, "", String());
    if (r.codigo <= 0) return -1;
    if (r.codigo != 200) return 0;
    JsonDocument resp;
    if (deserializeJson(resp, r.corpo) || !resp["token"].is<const char*>()) return 0;
    nova = resp["token"].as<const char*>();
  }
  Travado t;
  credencial[i] = nova;
  return 1;
}

// -2 = JSON inválido (lerCorpo já respondeu); -1 = posição inválida
int corpoI(JsonDocument& doc) {
  if (!comum::lerCorpo(doc)) return -2;
  const int i = doc["i"] | -1;
  return i >= 0 && i < static_cast<int>(MAX_REDE) ? i : -1;
}

void rotaPedir() {
  if (!comum::autorizado()) return;
  JsonDocument doc;
  const int i = corpoI(doc);
  if (i == -2) return;
  if (i < 0) return comum::erro(400, "módulo não encontrado");
  const char* metodo = doc["metodo"] | "GET";
  const char* caminho = doc["caminho"] | "";
  if (strncmp(caminho, "/api/", 5) != 0 || strstr(caminho, "..")) return comum::erro(400, "caminho inválido");
  if (strcmp(metodo, "GET") && strcmp(metodo, "POST") && strcmp(metodo, "PUT") && strcmp(metodo, "DELETE"))
    return comum::erro(400, "método inválido");
  String corpo;
  if (!doc["corpo"].isNull()) serializeJson(doc["corpo"], corpo);
  const Resposta r = acessoPedir(i, metodo, caminho, corpo, false);  // foi a pessoa que pediu
  if (r.codigo <= 0) return comum::erro(502, "o módulo não respondeu");
  // 401 aqui faria a página do Ninho sair da sessão: vira 403 com aviso de senha
  if (r.codigo == 401) {
    JsonDocument e;
    e["erro"] = acessoTemSenha(i) ? "a senha guardada do módulo não confere mais" : "precisa da senha do módulo";
    e["senha"] = true;
    return comum::responderJson(403, e);
  }
  comum::servidor().send(r.codigo, r.tipo.length() ? r.tipo : String("application/json"), r.corpo);
}

void rotaSenha() {
  if (!comum::autorizado()) return;
  JsonDocument doc;
  const int i = corpoI(doc);
  if (i == -2) return;
  IPAddress ip;
  TipoModulo tipo;
  if (i < 0 || !moduloAlvo(i, ip, tipo)) return comum::erro(400, "módulo não encontrado");
  const String senha = doc["senha"] | "";
  if (!senha.length() || senha.length() > 63) return comum::erro(400, "digite a senha do módulo");
  const int r = entrar(i, ip, tipo, senha);
  if (r < 0) return comum::erro(502, "o módulo não respondeu");
  if (r == 0) return comum::erro(400, "a senha do módulo não confere");
  guardarSenha(i, senha.c_str());
  comum::responderOk();
}

void rotaSair() {
  if (!comum::autorizado()) return;
  JsonDocument doc;
  const int i = corpoI(doc);
  if (i == -2) return;
  if (i < 0) return comum::erro(400, "módulo não encontrado");
  acessoEsquecer(i);
  comum::responderOk();
}

void rotaHora() {
  if (!comum::autorizado()) return;
  if (!comum::horaValida()) return comum::erro(400, "o Ninho ainda está sem hora certa");
  acessoPedirHora = true;
  comum::responderOk();
}

}  // namespace

void acessoIniciar() {
  trava = xSemaphoreCreateMutex();
  Preferences p;
  if (!p.begin("senhas", true)) return;
  char k[6];
  for (size_t i = 0; i < MAX_REDE; i++) {
    chave(i, k);
    temSenha[i] = p.isKey(k);
  }
  p.end();
}

// ------------------------------------------------- tela de cada módulo dentro do Ninho
//
// GET/POST/PUT/DELETE /m/<n>/<caminho> vai para http://<módulo n>/<caminho>, com a senha
// dele (cookie do Sabiá ou X-Token dos outros) e a resposta volta inteira, inclusive a
// página compactada (gzip). É assim que Ajustes mostra a tela de Ajustes do próprio
// módulo (/m/<n>/?embutido), igual à da página dele, sem copiar formulário nenhum.
// Precisa da senha do Ninho (cabeçalho ou cookie ninho_token) e da senha do módulo guardada.

// Escreve no navegador o que vem do módulo (HTTPClient::writeToStream desfaz o "chunked").
class ParaONavegador : public Stream {
 public:
  explicit ParaONavegador(WebServer& s) : s_(s) {}
  size_t write(const uint8_t* b, size_t n) override {
    s_.sendContent(reinterpret_cast<const char*>(b), n);
    return n;
  }
  size_t write(uint8_t c) override { return write(&c, 1); }
  int available() override { return 0; }
  int read() override { return -1; }
  int peek() override { return -1; }
  void flush() override {}

 private:
  WebServer& s_;
};

static String codificar(const String& v) {
  String r;
  for (size_t k = 0; k < v.length(); k++) {
    const char c = v[k];
    if (isalnum(static_cast<unsigned char>(c)) || c == '-' || c == '_' || c == '.' || c == '~') r += c;
    else {
      char h[4];
      snprintf(h, sizeof(h), "%%%02X", static_cast<unsigned char>(c));
      r += h;
    }
  }
  return r;
}

static void repassar(WebServer& s, size_t i, const char* metodo, const String& caminho, const String& corpo) {
  IPAddress ip;
  TipoModulo tipo;
  if (!moduloAlvo(i, ip, tipo)) return s.send(404, "application/json", "{\"erro\":\"modulo nao encontrado\"}");
  bool guardada;
  String cred;
  {
    Travado t;
    guardada = temSenha[i];
    cred = credencial[i];
  }
  if (!guardada) return s.send(403, "application/json", "{\"erro\":\"guarde a senha deste modulo no Ninho\"}");
  if (!cred.length() && entrar(i, ip, tipo, senhaGuardada(i)) == 1) {
    Travado t;
    cred = credencial[i];
  }
  const char* cab = ehSabia(tipo) ? "Cookie" : "X-Token";
  for (int tentativa = 0; tentativa < 2; tentativa++) {
    HTTPClient http;
    http.setConnectTimeout(2000);
    http.setTimeout(8000);
    if (!http.begin("http://" + ip.toString() + caminho)) return s.send(502, "application/json", "{\"erro\":\"modulo fora do ar\"}");
    static const char* coletar[] = {"Content-Type", "Content-Encoding"};
    http.collectHeaders(coletar, 2);
    if (cred.length()) http.addHeader(cab, cred);
    if (corpo.length()) http.addHeader("Content-Type", "application/json");
    const int codigo = corpo.length() ? http.sendRequest(metodo, corpo) : http.sendRequest(metodo);
    if (codigo <= 0) {
      http.end();
      return s.send(502, "application/json", "{\"erro\":\"modulo fora do ar\"}");
    }
    if (codigo == 401 && tentativa == 0 && entrar(i, ip, tipo, senhaGuardada(i)) == 1) {  // a sessão caiu: entra de novo
      http.end();
      Travado t;
      cred = credencial[i];
      continue;
    }
    const String enc = http.header("Content-Encoding");
    if (enc.length()) s.sendHeader("Content-Encoding", enc);
    s.sendHeader("Cache-Control", "no-store");
    const int tamanho = http.getSize();
    s.setContentLength(tamanho >= 0 ? static_cast<size_t>(tamanho) : CONTENT_LENGTH_UNKNOWN);
    const String tipoResp = http.header("Content-Type");
    s.send(codigo, tipoResp.length() ? tipoResp.c_str() : "application/octet-stream", "");
    ParaONavegador saida(s);
    if (tamanho != 0) http.writeToStream(&saida);
    if (tamanho < 0) s.sendContent("");  // fim do "chunked"
    http.end();
    return;
  }
}

class RotaDosModulos : public RequestHandler {
 public:
  bool canHandle(HTTPMethod, const String& uri) override { return uri.startsWith("/m/"); }
  bool handle(WebServer& s, HTTPMethod metodo, const String& uri) override {
    if (!comum::autorizadoSemResponder()) {
      s.send(401, "application/json", "{\"erro\":\"entre com a senha do Ninho\"}");
      return true;
    }
    const int barra = uri.indexOf('/', 3);
    const size_t i = static_cast<size_t>(uri.substring(3, barra < 0 ? uri.length() : barra).toInt());
    if (barra < 0) {  // "/m/3" -> "/m/3/" (os endereços relativos da página precisam da barra)
      s.sendHeader("Location", uri + "/");
      s.send(302, "text/plain", "");
      return true;
    }
    String caminho = uri.substring(barra);
    // Página, ajustes, estado e entrar: o Ninho responde da memória (configs.cpp)
    if (configsTratar(s, i, metodo, caminho)) return true;
    if (caminho.endsWith("/api/firmware") || caminho.endsWith("/api/atualizar")) {
      s.send(400, "application/json", "{\"erro\":\"atualize o firmware em Ajustes > Atualizar do Ninho ou na pagina do modulo\"}");
      return true;
    }
    String consulta;
    for (int k = 0; k < s.args(); k++) {
      if (s.argName(k) == "plain") continue;
      consulta += (consulta.length() ? "&" : "?") + codificar(s.argName(k)) + "=" + codificar(s.arg(k));
    }
    const char* nome = metodo == HTTP_POST ? "POST" : metodo == HTTP_PUT ? "PUT" : metodo == HTTP_DELETE ? "DELETE" : "GET";
    repassar(s, i, nome, caminho + consulta, s.hasArg("plain") ? s.arg("plain") : String());
    return true;
  }
};

void acessoRotas(WebServer& s) {
  s.addHandler(new RotaDosModulos());
  s.on("/api/modulo", HTTP_POST, rotaPedir);
  s.on("/api/modulo/senha", HTTP_POST, rotaSenha);
  s.on("/api/modulo/sair", HTTP_POST, rotaSair);
  s.on("/api/modulos/hora", HTTP_POST, rotaHora);
}

bool acessoTemSenha(size_t i) {
  Travado t;
  return i < MAX_REDE && temSenha[i];
}

void acessoEsquecer(size_t i) {
  if (i >= MAX_REDE) return;
  guardarSenha(i, "");
  Travado t;
  credencial[i] = String();
}

bool acessoEntrarDeNovo(size_t i) {
  IPAddress ip;
  TipoModulo tipo;
  return moduloAlvo(i, ip, tipo) && acessoTemSenha(i) && entrar(i, ip, tipo, senhaGuardada(i)) == 1;
}

void acessoSenhaTrocada(size_t i, const String& senha) {
  if (i >= MAX_REDE || !acessoTemSenha(i)) return;
  guardarSenha(i, senha.c_str());
  Travado t;
  credencial[i] = String();  // entra de novo com a nova
}

Resposta acessoPedir(size_t i, const char* metodo, const char* caminho, const String& corpo, bool automatico) {
  Resposta r;
  IPAddress ip;
  TipoModulo tipo;
  if (!moduloAlvo(i, ip, tipo)) {
    r.codigo = -1;
    return r;
  }
  const char* cab = ehSabia(tipo) ? "Cookie" : "X-Token";
  String cred;
  bool guardada;
  {
    Travado t;
    cred = credencial[i];
    guardada = temSenha[i];
  }
  if (!cred.length() && guardada && entrar(i, ip, tipo, senhaGuardada(i)) == 1) {
    Travado t;
    cred = credencial[i];
  }
  r = enviar(ip, metodo, caminho, corpo, cab, cred, nullptr, automatico);
  if (r.codigo == 401 && guardada && entrar(i, ip, tipo, senhaGuardada(i)) == 1) {  // a sessão caiu: entra de novo
    {
      Travado t;
      cred = credencial[i];
    }
    r = enviar(ip, metodo, caminho, corpo, cab, cred, nullptr, automatico);
  }
  return r;
}

bool acessoCabecalho(size_t i, String& nome, String& valor) {
  IPAddress ip;
  TipoModulo tipo;
  if (!moduloAlvo(i, ip, tipo) || !acessoTemSenha(i)) return false;
  nome = ehSabia(tipo) ? "Cookie" : "X-Token";
  // Entra de novo sempre: a sessão antiga pode ter caído e o envio do firmware é longo demais para repetir.
  if (entrar(i, ip, tipo, senhaGuardada(i)) != 1) return false;
  Travado t;
  valor = credencial[i];
  return valor.length() > 0;
}

// ------------------------------------------------------------ clima para o Sabiá Lite

namespace {
constexpr uint32_t CLIMA_VALIDO_MS = 15UL * 60 * 1000;
ClimaRepasse climaRadio;
uint32_t climaRadioMs = 0;

bool temAlgum(const ClimaRepasse& c) {
  return !isnan(c.temperatura) || !isnan(c.umidade) || !isnan(c.pressao) || !isnan(c.chuvaHojeMm) || !isnan(c.ventoMs);
}

// O primeiro Bem-te-vi do Wi-Fi que respondeu nos últimos 15 min.
bool climaDoWifi(ClimaRepasse& c) {
  for (size_t i = 0; i < MAX_REDE; i++) {
    ModuloRede m;
    uint32_t vistoHa;
    if (!moduloCopia(i, m, vistoHa) || m.tipo != TipoModulo::BemTeVi || vistoHa > CLIMA_VALIDO_MS / 1000) continue;
    const String bruto = moduloEstadoBruto(i);
    JsonDocument filtro, e;
    filtro["clima"] = true;
    if (!bruto.length() || deserializeJson(e, bruto, DeserializationOption::Filter(filtro))) continue;
    JsonVariantConst k = e["clima"];
    auto valor = [&k](const char* campo) { return k[campo].is<float>() || k[campo].is<int>() ? k[campo].as<float>() : NAN; };
    ClimaRepasse x;
    x.temperatura = valor("temperatura");
    x.umidade = valor("umidade");
    x.pressao = valor("pressao");
    x.chuvaHojeMm = valor("chuva_hoje_mm");
    x.ventoMs = valor("vento_ms");
    x.rajadaMs = valor("rajada_ms");
    if (temAlgum(x)) {
      c = x;
      return true;
    }
  }
  return false;
}
}  // namespace

void acessoClimaDoRadio(const ClimaRepasse& c, uint32_t idadeS) {
  Travado t;
  climaRadio = c;
  climaRadioMs = millis() - idadeS * 1000UL;  // vale a hora da medida, não a de agora
  if (!climaRadioMs) climaRadioMs = 1;
}

namespace {
String soloRadio = "[]";
}

void acessoSoloDoRadio(const String& lista) {
  Travado t;
  soloRadio = lista;
}

// A umidade de todos os João-de-Barro (Wi-Fi e rádio) para os Sabiá Lite: {acao:"soloNinho", sensores:[...]}.
// Cada setor do Sabiá Lite escolhe o seu pelo nome (Ajustes > Setores > Sensor de solo). Um sensor por
// nome, com a notícia mais nova; se a mais nova é de defeito (fio solto), ele fica de fora.
static void repassarSolo() {
  JsonDocument d;
  d["acao"] = "soloNinho";
  JsonArray sensores = d["sensores"].to<JsonArray>();
  const uint32_t agora = comum::agora();
  for (size_t i = 0; i < MAX_REDE; i++) {
    ModuloRede m;
    uint32_t vistoHa;
    if (!moduloCopia(i, m, vistoHa) || m.tipo != TipoModulo::JoaoDeBarro || m.ip == 0 || vistoHa == UINT32_MAX) continue;
    const String bruto = moduloEstadoBruto(i);
    JsonDocument e;
    if (!bruto.length() || deserializeJson(e, bruto)) continue;
    JsonVariantConst l = e["leitura"];
    const bool falha = !l["falha"].isNull();
    if (!falha && l["umidade"].isNull()) continue;
    JsonObject s = sensores.add<JsonObject>();
    s["nome"] = nomeDoSensor(i);
    if (falha) s["falha"] = true;
    else s["umidade"] = l["umidade"].as<float>();
    const uint32_t tempo = l["tempo"] | 0UL;
    s["idade_s"] = tempo > 1700000000UL && agora > tempo ? agora - tempo : vistoHa;  // sem hora: desde a resposta
    JsonVariantConst lim = e["limites"];
    if (!lim.isNull()) {
      s["encharcado"] = lim["encharcado"];
      s["atencao"] = lim["atencao"];
      s["critico"] = lim["critico"];
    }
  }
  {
    Travado t;
    JsonDocument r;
    if (!deserializeJson(r, soloRadio))
      for (JsonVariantConst v : r.as<JsonArrayConst>()) {
        const char* nome = v["nome"] | "";
        JsonObject igual;
        for (JsonObject s : sensores)
          if (!strcmp(s["nome"] | "", nome)) igual = s;
        if (!igual) {
          sensores.add(v);
        } else if ((v["idade_s"] | 0UL) < (igual["idade_s"] | 0UL)) {
          igual["idade_s"] = v["idade_s"];
          if (v["falha"] | false) {
            igual["falha"] = true;
          } else {
            igual["umidade"] = v["umidade"];
            if (!v["estado"].isNull()) igual["estado"] = v["estado"];
            igual.remove("falha");
          }
        }
      }
  }
  for (size_t k = sensores.size(); k-- > 0;)
    if (sensores[k]["falha"] | false) sensores.remove(k);
  if (!sensores.size()) return;
  String corpo;
  serializeJson(d, corpo);
  for (size_t i = 0; i < MAX_REDE; i++) {
    ModuloRede m;
    uint32_t vistoHa;
    if (!moduloCopia(i, m, vistoHa) || m.tipo != TipoModulo::SabiaLite || !acessoTemSenha(i)) continue;
    const Resposta r = acessoPedir(i, "POST", "/api/comando", corpo);
    Serial.printf("[ninho] solo -> Sabia Lite %u: %d\n", static_cast<unsigned>(i), r.codigo);
  }
}

// Pedidos de leitura antes das regas: cada Sabiá Lite diz em quantos minutos começa o próximo setor de cada
// sensor (sistema.soloPedidos). O João-de-Barro com Wi-Fi recebe na hora (/api/acordar, 5 min antes);
// o do rádio recebe quando der notícia (acessoLeituraPedida).
namespace {
struct PedidoSolo { char nome[32]; uint32_t em; };
PedidoSolo pedidosSolo[8];
}

uint32_t acessoLeituraPedida(const char* nome) {
  Travado t;
  for (const auto& p : pedidosSolo) if (p.nome[0] && strcmp(p.nome, nome) == 0) return p.em;
  return 0;
}

static void pedirLeiturasAntesDaRega() {
  const uint32_t agora = comum::agora();
  if (!comum::horaValida()) return;
  PedidoSolo novos[8] = {};
  uint8_t n = 0;
  for (size_t i = 0; i < MAX_REDE && n < 8; i++) {
    ModuloRede m;
    uint32_t vistoHa;
    // Sem notícia há mais de 10 min, o "começa em X min" dele está parado no tempo: pediria leituras sem parar.
    if (!moduloCopia(i, m, vistoHa) || m.tipo != TipoModulo::SabiaLite || vistoHa > 600) continue;
    const String bruto = moduloEstadoBruto(i);
    JsonDocument filtro, e;
    filtro["sistema"]["soloPedidos"] = true;
    if (!bruto.length() || deserializeJson(e, bruto, DeserializationOption::Filter(filtro))) continue;
    for (JsonVariantConst p : e["sistema"]["soloPedidos"].as<JsonArrayConst>()) {
      const char* nome = p["nome"] | "";
      const uint32_t emMin = p["em_min"] | 0UL;
      if (!nome[0] || emMin < 6 || n >= 8) continue;  // menos de 6 min: não dá tempo
      const uint32_t quando = agora - vistoHa + emMin * 60UL - 5UL * 60UL;  // contado de quando o Lite disse
      if (quando <= agora) continue;
      snprintf(novos[n].nome, sizeof(novos[n].nome), "%s", nome);
      novos[n].em = quando;
      n++;
    }
  }
  {
    Travado t;
    memcpy(pedidosSolo, novos, sizeof(novos));
  }
  for (uint8_t k = 0; k < n; k++) {
    for (size_t i = 0; i < MAX_REDE; i++) {
      ModuloRede m;
      uint32_t vistoHa;
      if (!moduloCopia(i, m, vistoHa) || m.tipo != TipoModulo::JoaoDeBarro || m.ip == 0 || vistoHa > 600 || !acessoTemSenha(i)) continue;
      const String bruto = moduloEstadoBruto(i);
      JsonDocument filtro, e;
      filtro["proxima_extra"] = true;
      if (!bruto.length() || deserializeJson(e, bruto, DeserializationOption::Filter(filtro))) continue;
      const String nome = nomeDoSensor(i);
      if (nome != novos[k].nome || (e["proxima_extra"] | 0UL) == novos[k].em) continue;
      String corpo = String("{\"em\":[") + novos[k].em + "]}";
      const Resposta r = acessoPedir(i, "POST", "/api/acordar", corpo);
      Serial.printf("[ninho] leitura antes da rega -> %s: %d\n", nome.c_str(), r.codigo);
    }
  }
}

void acessoRepassarClima() {
  repassarSolo();
  pedirLeiturasAntesDaRega();
  ClimaRepasse c;
  bool tem = climaDoWifi(c);  // o do Wi-Fi tem mais medidas
  if (!tem) {
    Travado t;
    if (climaRadioMs && millis() - climaRadioMs < CLIMA_VALIDO_MS && temAlgum(climaRadio)) {
      c = climaRadio;
      tem = true;
    }
  }
  if (!tem) return;  // sem estação: o Sabiá Lite não recebe nada e esconde o clima
  JsonDocument d;
  d["acao"] = "climaNinho";
  auto por = [&d](const char* k, float v) { if (!isnan(v)) d[k] = v; };
  por("temperatura", c.temperatura);
  por("umidade", c.umidade);
  por("pressao", c.pressao);
  por("chuva_hoje_mm", c.chuvaHojeMm);
  por("vento_ms", c.ventoMs);
  por("rajada_ms", c.rajadaMs);
  String corpo;
  serializeJson(d, corpo);
  for (size_t i = 0; i < MAX_REDE; i++) {
    ModuloRede m;
    uint32_t vistoHa;
    if (!moduloCopia(i, m, vistoHa) || m.tipo != TipoModulo::SabiaLite || !acessoTemSenha(i)) continue;
    const Resposta r = acessoPedir(i, "POST", "/api/comando", corpo);
    Serial.printf("[ninho] clima -> Sabia Lite %u: %d\n", static_cast<unsigned>(i), r.codigo);
  }
}

void acessoAcertarHora(size_t i) {
  IPAddress ip;
  TipoModulo tipo;
  if (!comum::horaValida() || !moduloAlvo(i, ip, tipo)) return;
  const String bruto = moduloEstadoBruto(i);
  if (!bruto.length()) return;  // ainda não respondeu: tenta na próxima volta
  JsonDocument filtro, e;
  filtro["agora"] = true;
  filtro["hora"] = true;
  filtro["hora_valida"] = true;
  if (deserializeJson(e, bruto, DeserializationOption::Filter(filtro))) return;
  const uint32_t agora = comum::agora();
  const int fuso = comum::config().fuso_min;
  if (ehSabia(tipo)) {
    // Sem relógio (hora null) o Sabiá recusa; sem senha não dá para mandar o comando.
    if (e["hora"].isNull() || !acessoTemSenha(i)) return;
    if (!precisaAcertar(segundosDoIso(e["hora"] | "", fuso), agora)) return;
    char local[20];
    isoLocal(agora, fuso, local);
    JsonDocument c;
    c["acao"] = "acertarHora";
    c["hora"] = local;
    String corpo;
    serializeJson(c, corpo);
    const Resposta r = acessoPedir(i, "POST", "/api/comando", corpo);
    Serial.printf("[ninho] hora -> modulo %u: %d\n", static_cast<unsigned>(i), r.codigo);
  } else {
    const int64_t dele = (e["hora_valida"] | true) ? static_cast<int64_t>(e["agora"] | 0UL) : 0;
    if (!precisaAcertar(dele, agora)) return;
    JsonDocument c;
    c["agora"] = agora;
    c["fuso_min"] = fuso;
    String corpo;
    serializeJson(c, corpo);
    const Resposta r = acessoPedir(i, "POST", "/api/hora", corpo);  // aberto nos módulos da base comum e no JdB
    Serial.printf("[ninho] hora -> modulo %u: %d\n", static_cast<unsigned>(i), r.codigo);
  }
}

}  // namespace ninho
