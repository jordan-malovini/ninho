#include "acesso.h"

#include <ArduinoJson.h>
#include <HTTPClient.h>
#include <Preferences.h>

#include "Base.h"
#include "Hora.h"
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
                const char* cabecalho, const String& valor, String* cookieNovo = nullptr) {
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
  const Resposta r = acessoPedir(i, metodo, caminho, corpo);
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

void acessoRotas(WebServer& s) {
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

Resposta acessoPedir(size_t i, const char* metodo, const char* caminho, const String& corpo) {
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
  r = enviar(ip, metodo, caminho, corpo, cab, cred);
  if (r.codigo == 401 && guardada && entrar(i, ip, tipo, senhaGuardada(i)) == 1) {  // a sessão caiu: entra de novo
    {
      Travado t;
      cred = credencial[i];
    }
    r = enviar(ip, metodo, caminho, corpo, cab, cred);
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
