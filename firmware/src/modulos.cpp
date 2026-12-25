#include "modulos.h"

#include <ESPmDNS.h>
#include <HTTPClient.h>
#include <Preferences.h>
#include <WiFi.h>

#include "Base.h"
#include "acesso.h"
#include "configs.h"

namespace ninho {

namespace {

constexpr uint32_t PROCURAR_A_CADA_MS = 5 * 60 * 1000;
constexpr uint32_t CONSULTAR_A_CADA_MS = 3000;  // um módulo por vez
constexpr size_t ESTADO_MAXIMO = 8192;          // um /api/estado maior que isso é ignorado
constexpr uint32_t FOLGA_MEMORIA = 40000;       // não embute estados se a memória livre ficar abaixo disso

ListaRede lista;
String bruto[MAX_REDE];        // o último /api/estado de cada módulo, como ele mandou
uint32_t vistoSeg[MAX_REDE];   // segundos desde que a placa ligou (não depende da hora certa)
uint8_t falhas[MAX_REDE];
SemaphoreHandle_t trava = nullptr;
volatile bool pedirProcura = true;

struct Travado {
  Travado() { xSemaphoreTake(trava, portMAX_DELAY); }
  ~Travado() { xSemaphoreGive(trava); }
};

uint32_t segundos() { return millis() / 1000; }

// Guardado na NVS como "tipo|host|nome", um por posição (m0, m1...).
void salvar(size_t i) {
  Preferences p;
  if (!p.begin("modulos", false)) return;
  char chave[6];
  snprintf(chave, sizeof(chave), "m%u", static_cast<unsigned>(i));
  const ModuloRede* m = lista.em(i);
  if (m) {
    char linha[80];
    snprintf(linha, sizeof(linha), "%s|%s|%s", chaveDoTipo(m->tipo), m->host, m->nome);
    p.putString(chave, linha);
  } else {
    p.remove(chave);
  }
  p.end();
}

void restaurarTudo() {
  Preferences p;
  if (!p.begin("modulos", true)) return;
  char chave[6];
  for (size_t i = 0; i < MAX_REDE; i++) {
    snprintf(chave, sizeof(chave), "m%u", static_cast<unsigned>(i));
    if (!p.isKey(chave)) continue;
    String linha = p.getString(chave, "");
    const int a = linha.indexOf('|'), b = linha.indexOf('|', a + 1);
    if (a < 0 || b < 0) continue;
    lista.restaurar(i, tipoDaChave(linha.substring(0, a).c_str()), linha.substring(a + 1, b).c_str(),
                    linha.substring(b + 1).c_str());
  }
  p.end();
}

uint32_t ipDe(const IPAddress& ip) { return static_cast<uint32_t>(ip); }

void procurar() {
  const int n = MDNS.queryService("http", "tcp");
  for (int k = 0; k < n; k++) {
    const String host = MDNS.hostname(k);
    const IPAddress ip = MDNS.address(k);
    int i = -1;
    Anotado r;
    {
      Travado t;
      r = lista.anotar(host.c_str(), ipDe(ip), comum::agora(), &i);
      if (i >= 0) vistoSeg[i] = segundos();
    }
    if (r == Anotado::Novo) {
      salvar(i);
      Serial.printf("[ninho] modulo novo no Wi-Fi: %s (%s)\n", host.c_str(), ip.toString().c_str());
    } else if (r == Anotado::TipoCheio) {
      Serial.printf("[ninho] %s: ja tem 10 desse tipo\n", host.c_str());
    }
  }
}

// O endereço de um módulo: o IP anotado, ou o próprio host se for um IP digitado,
// ou perguntado de novo ao mDNS se ele parou de responder.
bool endereco(size_t i, IPAddress& ip) {
  char host[TAMANHO_HOST];
  uint32_t anotado;
  {
    Travado t;
    const ModuloRede* m = lista.em(i);
    if (!m) return false;
    strncpy(host, m->host, sizeof(host));
    anotado = m->ip;
  }
  if (ip.fromString(host)) return true;
  if (anotado && falhas[i] < 3) {
    ip = IPAddress(anotado);
    return true;
  }
  ip = MDNS.queryHost(host, 1500);
  if (ipDe(ip) == 0) return false;
  Travado t;
  lista.anotar(host, ipDe(ip), comum::agora());
  return true;
}

}  // namespace

static void hostDoRadio(TipoModulo tipo, uint16_t id, char host[TAMANHO_HOST]) {
  snprintf(host, TAMANHO_HOST, "radio-%s-%u", chaveDoTipo(tipo), static_cast<unsigned>(id));
}

// Módulo que fala pelo rádio: se ele também está no Wi-Fi, é o mesmo lugar na lista; senão ganha
// um ("radio-<tipo>-<id>", sem IP), para ter a tela de Ajustes no Ninho e os ajustes guardados.
int moduloDoRadio(TipoModulo tipo, uint16_t id) {
  if (tipo == TipoModulo::Outro) return -1;
  char host[TAMANHO_HOST];
  hostDoRadio(tipo, id, host);
  int i = -1;
  Anotado a;
  {
    Travado t;
    const int w = lista.doRadio(tipo, id);
    if (w >= 0) return w;
    i = lista.procurar(host);
    if (i >= 0) return i;
    a = lista.anotar(host, 0, comum::agora(), &i, tipo);
  }
  if (a == Anotado::Novo && i >= 0) salvar(static_cast<size_t>(i));
  return i;
}

int moduloDoRadioExistente(TipoModulo tipo, uint16_t id) {
  if (tipo == TipoModulo::Outro) return -1;
  char host[TAMANHO_HOST];
  hostDoRadio(tipo, id, host);
  Travado t;
  const int w = lista.doRadio(tipo, id);
  return w >= 0 ? w : lista.procurar(host);
}

static String nomeDoSensorDe(const ModuloRede& m, const String& estado);

String nomeDoSensor(size_t i) {
  ModuloRede m;
  String estado;
  {
    Travado t;
    const ModuloRede* p = lista.em(i);
    if (!p) return String();
    m = *p;
    estado = bruto[i];
  }
  return nomeDoSensorDe(m, estado);
}

static String nomeDoSensorDe(const ModuloRede& m, const String& estado) {
  if (m.nome[0]) return m.nome;
  if (estado.length()) {
    JsonDocument filtro, e;
    filtro["nome"] = true;
    if (!deserializeJson(e, estado, DeserializationOption::Filter(filtro))) {
      const char* nome = e["nome"] | "";
      if (nome[0] && strcmp(nome, "Ponto 1") != 0) return nome;  // "Ponto 1" é o de fábrica
    }
  }
  const uint16_t numero = numeroDeRadio(m.tipo, m.host, m.radio);
  return numero ? "Sensor " + String(numero) : String(m.host);
}

bool moduloAlvo(size_t i, IPAddress& ip, TipoModulo& tipo) {
  {
    Travado t;
    const ModuloRede* m = lista.em(i);
    if (!m) return false;
    tipo = m->tipo;
  }
  return endereco(i, ip);
}

bool moduloCopia(size_t i, ModuloRede& copia, uint32_t& vistoHa) {
  Travado t;
  const ModuloRede* m = lista.em(i);
  if (!m) return false;
  copia = *m;
  vistoHa = vistoSeg[i] && bruto[i].length() ? segundos() - vistoSeg[i] : UINT32_MAX;
  return true;
}

String moduloEstadoBruto(size_t i) {
  Travado t;
  return i < MAX_REDE ? bruto[i] : String();
}

namespace {

// O módulo apareceu no Wi-Fi e já estava na lista só pelo rádio: o nome dado a ele vai junto.
void herdarNome(size_t w) {
  {
    Travado t;
    const ModuloRede* m = lista.em(w);
    if (!m || m->nome[0] || soDoRadio(m->host)) return;
    char host[TAMANHO_HOST];
    hostDoRadio(m->tipo, numeroDeRadio(m->tipo, m->host, m->radio), host);
    const int r = lista.procurar(host);
    if (r < 0 || !lista.em(r)->nome[0]) return;
    char nome[TAMANHO_NOME];
    strlcpy(nome, lista.em(r)->nome, sizeof(nome));
    lista.renomear(w, nome);
  }
  salvar(w);
}

void consultar(size_t i) {
  IPAddress ip;
  if (!endereco(i, ip)) {
    if (falhas[i] < 255) falhas[i]++;
    return;
  }
  HTTPClient http;
  http.setConnectTimeout(1500);
  http.setTimeout(2500);
  if (!http.begin("http://" + ip.toString() + "/api/estado")) return;
  http.addHeader("X-Ninho", "1");  // pedido automático: não segura o Wi-Fi do sensor ligado
  const int codigo = http.GET();
  const int tamanho = http.getSize();
  if (codigo == 200 && tamanho <= static_cast<int>(ESTADO_MAXIMO)) {
    String corpo = http.getString();
    if (corpo.length() && corpo.length() <= ESTADO_MAXIMO && corpo[0] == '{') {
      JsonDocument filtro, e;
      filtro["radio_id"] = true;
      const long numero = deserializeJson(e, corpo, DeserializationOption::Filter(filtro)) ? 0 : e["radio_id"] | 0L;
      {
        Travado t;
        bruto[i] = corpo;
        vistoSeg[i] = segundos();
        lista.visto(i, comum::agora());
        lista.definirRadio(i, numero);
        falhas[i] = 0;
      }
      herdarNome(i);
    }
  } else if (falhas[i] < 255) {
    falhas[i]++;
  }
  http.end();
}

void tarefa(void*) {
  uint32_t ultimaProcura = 0, ultimaHora = 0, ultimoClima = 0;
  size_t proximo = 0;
  for (;;) {
    const bool temRede = WiFi.isConnected() || WiFi.softAPgetStationNum() > 0;
    if (temRede && (pedirProcura || millis() - ultimaProcura > PROCURAR_A_CADA_MS)) {
      pedirProcura = false;
      ultimaProcura = millis();
      procurar();
    }
    // O Ninho passa a hora para todos: na partida (depois da primeira volta), a cada 6 h e quando pedem
    const bool vezDaHora = acessoPedirHora || (ultimaHora == 0 ? millis() > 60000 : millis() - ultimaHora > 6UL * 3600 * 1000);
    if (temRede && comum::horaValida() && vezDaHora) {
      acessoPedirHora = false;
      ultimaHora = millis();
      for (size_t i = 0; i < MAX_REDE; i++) {
        bool usado;
        {
          Travado t;
          usado = lista.em(i) != nullptr;
        }
        if (usado) acessoAcertarHora(i);
      }
    }
    // Clima do Bem-te-vi para os Sabiá Lite, a cada 5 min (o primeiro depois de 1 min, com os módulos já lidos)
    if (temRede && (ultimoClima == 0 ? millis() > 60000 : millis() - ultimoClima > 5UL * 60 * 1000)) {
      ultimoClima = millis();
      acessoRepassarClima();
    }
    if (temRede) configsTick();  // ajustes pendentes e cópias novas (um módulo por volta)
    if (temRede) {
      for (size_t n = 0; n < MAX_REDE; n++) {
        const size_t i = (proximo + n) % MAX_REDE;
        bool noWifi;
        {
          Travado t;
          const ModuloRede* m = lista.em(i);
          noWifi = m && !soDoRadio(m->host);  // só no rádio não tem IP: procurar o nome só gastaria tempo
        }
        if (noWifi) {
          consultar(i);
          proximo = i + 1;
          break;
        }
      }
    }
    vTaskDelay(pdMS_TO_TICKS(CONSULTAR_A_CADA_MS));
  }
}

// -2 = JSON inválido (lerCorpo já respondeu); -1 = módulo não existe
int indiceDoCorpo(JsonDocument& doc) {
  if (!comum::lerCorpo(doc)) return -2;
  const int i = doc["i"] | -1;
  Travado t;
  return i >= 0 && lista.em(i) ? i : -1;
}

void rotaProcurar() {
  if (!comum::autorizado()) return;
  pedirProcura = true;
  comum::responderOk();
}

void rotaNome() {
  if (!comum::autorizado()) return;
  JsonDocument doc;
  const int i = indiceDoCorpo(doc);
  if (i == -2) return;
  if (i < 0) return comum::erro(400, "módulo não encontrado");
  {
    Travado t;
    lista.renomear(i, doc["nome"] | "");
  }
  salvar(i);
  comum::responderOk();
}

void rotaEsquecer() {
  if (!comum::autorizado()) return;
  JsonDocument doc;
  const int i = indiceDoCorpo(doc);
  if (i == -2) return;
  if (i < 0) return comum::erro(400, "módulo não encontrado");
  {
    Travado t;
    lista.esquecer(i);
    bruto[i] = String();
    falhas[i] = 0;
  }
  salvar(i);
  acessoEsquecer(i);
  configsEsquecer(i);
  comum::responderOk();
}

void rotaAdicionar() {
  if (!comum::autorizado()) return;
  JsonDocument doc;
  if (!comum::lerCorpo(doc)) return;
  const char* end = doc["endereco"] | "";
  const TipoModulo tipo = tipoDaChave(doc["tipo"] | "");
  if (!end[0] || strlen(end) >= TAMANHO_HOST) return comum::erro(400, "endereço inválido");
  if (tipo == TipoModulo::Outro || tipo == TipoModulo::Ninho) return comum::erro(400, "escolha o tipo do módulo");
  IPAddress ip;
  const uint32_t ipv4 = ip.fromString(end) ? ipDe(ip) : 0;
  int i = -1;
  Anotado r;
  {
    Travado t;
    r = lista.anotar(end, ipv4, comum::agora(), &i, tipo);
  }
  if (r == Anotado::TipoCheio) return comum::erro(400, "já tem 10 módulos desse tipo");
  if (r == Anotado::ListaCheia) return comum::erro(400, "a lista está cheia");
  if (i < 0) return comum::erro(400, "não deu para adicionar");
  salvar(i);
  comum::responderOk();
}

}  // namespace

void modulosIniciar() {
  trava = xSemaphoreCreateMutex();
  restaurarTudo();
  acessoIniciar();
  Serial.printf("[ninho] %u modulos guardados\n", static_cast<unsigned>(lista.quantos()));
  xTaskCreatePinnedToCore(tarefa, "modulos", 8192, nullptr, 1, nullptr, 0);
}

void modulosEstado(JsonObject e) {
  JsonArray rede = e["rede"].to<JsonArray>();
  const uint32_t agora = comum::agora(), seg = segundos();
  Travado t;
  for (size_t i = 0; i < MAX_REDE; i++) {
    const ModuloRede* m = lista.em(i);
    if (!m) continue;
    JsonObject o = rede.add<JsonObject>();
    o["i"] = i;
    o["tipo"] = chaveDoTipo(m->tipo);
    o["host"] = m->host;
    o["nome"] = m->nome;
    if (m->tipo == TipoModulo::JoaoDeBarro) o["sensor"] = nomeDoSensorDe(*m, bruto[i]);  // o nome que o Sabiá Lite vê
    if (soDoRadio(m->host)) {  // o mesmo que um do Wi-Fi: a página mostra um só
      const int w = lista.doRadio(m->tipo, numeroDeRadio(m->tipo, m->host, 0));
      if (w >= 0) o["mesmo_que"] = w;
    }
    o["senha"] = acessoTemSenha(i);
    if (m->ip) o["ip"] = IPAddress(m->ip).toString();
    if (vistoSeg[i] && bruto[i].length()) {
      const uint32_t ha = seg - vistoSeg[i];
      o["visto_ha"] = ha;
      if (comum::horaValida()) o["visto"] = agora - ha;
      o["no_ar"] = ha <= 600;
      if (ESP.getFreeHeap() > FOLGA_MEMORIA + bruto[i].length() * 2) o["estado"] = serialized(bruto[i]);
    } else {
      o["no_ar"] = false;
    }
  }
}

void modulosRotas(WebServer& s) {
  s.on("/api/modulos/procurar", HTTP_POST, rotaProcurar);
  s.on("/api/modulos/nome", HTTP_POST, rotaNome);
  s.on("/api/modulos/esquecer", HTTP_POST, rotaEsquecer);
  s.on("/api/modulos/adicionar", HTTP_POST, rotaAdicionar);
  acessoRotas(s);
}

}  // namespace ninho
