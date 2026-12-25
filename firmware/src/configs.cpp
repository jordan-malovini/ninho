#include "configs.h"

#include <Preferences.h>

#include <memory>

#include "Base.h"
#include "acesso.h"
#include "modulos.h"
#include "paginas_modulos.h"

namespace ninho {

namespace {

constexpr uint32_t TENTAR_DE_NOVO_MS = 2UL * 60 * 1000;   // entrega pendente pelo Wi-Fi
constexpr uint32_t ATUALIZAR_COPIA_MS = 30UL * 60 * 1000;  // cópia nova lida do módulo
constexpr size_t CONFIG_MAXIMA = 12000;                      // bytes do documento de ajustes

struct Copia {
  String doc;              // ajustes do módulo (JSON), como o GET /api/config dele devolve
  String host;             // de quem é (o número i pode passar a outro módulo)
  bool pendente = false;   // salvo no Ninho e ainda não entregue
  uint32_t versao = 0;     // sobe a cada Salvar (o rádio confirma por ela)
  uint32_t salvo = 0, entregue = 0, lida = 0;  // horas (s desde 1970)
  char via[8] = "";        // "wifi" ou "radio": por onde foi a última entrega
  char erro[64] = "";
  uint32_t ultimaTentativaMs = 0, ultimaLeituraMs = 0;
};

Copia copias[MAX_REDE];
SemaphoreHandle_t trava = nullptr;

struct Travado {
  Travado() { xSemaphoreTake(trava, portMAX_DELAY); }
  ~Travado() { xSemaphoreGive(trava); }
};

const char* chaveTipo(TipoModulo t) {
  switch (t) {
    case TipoModulo::Sabia: return "sabia";
    case TipoModulo::SabiaLite: return "sabialite";
    case TipoModulo::BemTeVi: return "bemtevi";
    case TipoModulo::JoaoDeBarro: return "joaodebarro";
    default: return "";
  }
}
bool ehSabia(TipoModulo t) { return t == TipoModulo::Sabia || t == TipoModulo::SabiaLite; }

// Tira as senhas da cópia depois de entregue (o módulo também não as devolve) e diz se a
// senha da página dele mudou: o Ninho passa a entrar com a nova.
String tirarSenhas(TipoModulo tipo, String& doc) {
  JsonDocument d;
  if (deserializeJson(d, doc)) return String();
  String nova;
  if (ehSabia(tipo)) {
    nova = d["seguranca"]["novaSenha"] | "";
    d["seguranca"].remove("novaSenha");
    d["rede"].remove("wifiSenha");
    d["rede"].remove("apSenha");
  } else {
    nova = d["senha_ajustes"] | "";
    d.remove("senha_ajustes");
    d.remove("senha_wifi");
    d.remove("casa_senha");
  }
  doc = String();
  serializeJson(d, doc);
  return nova.length() >= 4 ? nova : String();
}

// ---------------------------------------------------------------- guardar na placa

void chave(char* k, char letra, size_t i) { snprintf(k, 8, "%c%u", letra, static_cast<unsigned>(i)); }

void gravar(size_t i) {
  Preferences p;
  if (!p.begin("cfgmod", false)) return;
  char k[8];
  Copia c;
  {
    Travado t;
    c = copias[i];
  }
  chave(k, 'c', i);
  bool gravou = true;
  if (c.doc.length()) gravou = p.putBytes(k, c.doc.c_str(), c.doc.length()) == c.doc.length();
  else p.remove(k);
  chave(k, 'h', i);
  p.putString(k, c.host);
  chave(k, 'p', i);
  p.putBool(k, c.pendente);
  chave(k, 'v', i);
  p.putULong(k, c.versao);
  chave(k, 's', i);
  p.putULong(k, c.salvo);
  chave(k, 'e', i);
  p.putULong(k, c.entregue);
  p.end();
  if (!gravou) {  // a memória de ajustes da placa encheu: a cópia vale só até desligar
    Travado t;
    strlcpy(copias[i].erro, "o Ninho ficou sem espaco para guardar", sizeof(copias[i].erro));
  }
}

void carregar() {
  Preferences p;
  if (!p.begin("cfgmod", true)) return;
  char k[8];
  for (size_t i = 0; i < MAX_REDE; i++) {
    chave(k, 'c', i);
    const size_t n = p.isKey(k) ? p.getBytesLength(k) : 0;
    if (!n || n > CONFIG_MAXIMA) continue;
    std::unique_ptr<char[]> b(new char[n + 1]);
    p.getBytes(k, b.get(), n);
    b[n] = 0;
    Copia& c = copias[i];
    c.doc = b.get();
    chave(k, 'h', i);
    c.host = p.getString(k, "");
    chave(k, 'p', i);
    c.pendente = p.getBool(k, false);
    chave(k, 'v', i);
    c.versao = p.getULong(k, 0);
    chave(k, 's', i);
    c.salvo = p.getULong(k, 0);
    chave(k, 'e', i);
    c.entregue = p.getULong(k, 0);
  }
  p.end();
}

// A cópia é deste módulo? (o número i pode ter passado a outro depois de "esquecer")
bool copiaDoModulo(size_t i, const ModuloRede& m) {
  Travado t;
  if (copias[i].host.length() && copias[i].host != m.host) copias[i] = Copia();
  return copias[i].doc.length() > 0;
}

// ---------------------------------------------------------------- Wi-Fi

bool noWifi(size_t i) {
  ModuloRede m;
  uint32_t vistoHa;
  return moduloCopia(i, m, vistoHa) && m.ip != 0 && vistoHa < 15 * 60 && acessoTemSenha(i);
}

// Lê os ajustes do módulo pelo Wi-Fi e guarda (se não houver mudança esperando para ir).
bool lerDoModulo(size_t i) {
  ModuloRede m;
  uint32_t vistoHa;
  if (!moduloCopia(i, m, vistoHa) || !acessoTemSenha(i)) return false;
  Resposta r = acessoPedir(i, "GET", "/api/config");
  // Ler é livre: com a sessão vencida o Sabiá responde, mas esconde campos (nome do Wi-Fi, local...).
  if (r.codigo == 200 && r.corpo.indexOf("Oculto\":true") >= 0 && acessoEntrarDeNovo(i)) r = acessoPedir(i, "GET", "/api/config");
  if (r.codigo != 200 || !r.corpo.length() || r.corpo[0] != '{' || r.corpo.length() > CONFIG_MAXIMA) return false;
  {
    Travado t;
    Copia& c = copias[i];
    c.ultimaLeituraMs = millis();
    if (c.pendente) return true;  // o que a pessoa salvou vale mais
    if (c.doc == r.corpo && c.host == m.host) return true;
    c.doc = r.corpo;
    c.host = m.host;
    c.lida = comum::agora();
  }
  gravar(i);
  return true;
}

// Entrega o pendente pelo Wi-Fi. Devolve o código do módulo (200 = entregue).
int entregarPeloWifi(size_t i) {
  ModuloRede m;
  uint32_t vistoHa;
  if (!moduloCopia(i, m, vistoHa)) return -1;
  String doc, senhaNova;
  uint32_t versao;
  {
    Travado t;
    if (!copias[i].pendente) return 200;
    doc = copias[i].doc;
    versao = copias[i].versao;
    copias[i].ultimaTentativaMs = millis();
  }
  const Resposta r = acessoPedir(i, ehSabia(m.tipo) ? "PUT" : "POST", "/api/config", doc);
  {
    Travado t;
    Copia& c = copias[i];
    if (c.versao != versao) {
      // salvaram de novo no meio do envio: a versão nova vai na próxima volta
    } else if (r.codigo == 200) {
      c.pendente = false;
      c.entregue = comum::agora();
      strlcpy(c.via, "wifi", sizeof(c.via));
      c.erro[0] = 0;
      senhaNova = tirarSenhas(m.tipo, c.doc);
    } else if (r.codigo >= 400 && r.codigo < 500 && r.codigo != 401) {
      // O módulo recusou (valor fora da faixa...): fica o motivo, e a cópia volta a ser a dele
      JsonDocument e;
      const char* motivo = !deserializeJson(e, r.corpo) && e["erro"].is<const char*>() ? e["erro"].as<const char*>() : r.corpo.c_str();
      snprintf(c.erro, sizeof(c.erro), "%s", motivo);
      c.pendente = false;
      c.doc = String();  // lida de novo na próxima volta
    } else {
      snprintf(c.erro, sizeof(c.erro), r.codigo <= 0 ? "modulo fora do ar" : "o modulo respondeu %d", r.codigo);
    }
  }
  if (senhaNova.length()) acessoSenhaTrocada(i, senhaNova);
  gravar(i);
  if (r.codigo >= 400 && r.codigo < 500 && r.codigo != 401) lerDoModulo(i);
  return r.codigo;
}

// ---------------------------------------------------------------- respostas

void responder(WebServer& s, int codigo, const String& json) {
  s.sendHeader("Cache-Control", "no-store");
  s.send(codigo, "application/json", json);
}

void servirPagina(WebServer& s, const ModuloRede& m) {
  const char* tipo = chaveTipo(m.tipo);
  for (const PaginaModulo& p : PAGINAS_MODULOS) {
    if (strcmp(p.tipo, tipo) != 0 || !p.tamanho) continue;
    s.sendHeader("Content-Encoding", "gzip");
    s.sendHeader("Cache-Control", "no-store");
    s.send_P(200, "text/html; charset=utf-8", reinterpret_cast<const char*>(p.dados), p.tamanho);
    return;
  }
  s.send(404, "text/plain", "o Ninho nao tem a pagina deste tipo de modulo");
}

// Estado para a tela: o último do módulo (Wi-Fi), com a sessão aberta (o Ninho já entrou),
// ou um mínimo, para quem só fala pelo rádio.
void servirEstado(WebServer& s, size_t i, const ModuloRede& m) {
  JsonDocument e;
  const String bruto = moduloEstadoBruto(i);
  if (!bruto.length() || deserializeJson(e, bruto)) {
    e.clear();
    e["nome"] = m.nome[0] ? m.nome : m.host;
    e["versao"] = "–";
    e["agora"] = comum::agora();
    e["hora_valida"] = comum::horaValida();
    e["sistema"]["ip"] = "";
    e["setores"].to<JsonArray>();
    e["fila"].to<JsonArray>();
  }
  e["sessao"]["logado"] = true;  // páginas do Sabiá
  String corpo;
  serializeJson(e, corpo);
  responder(s, 200, corpo);
}

void servirConfig(WebServer& s, size_t i, const ModuloRede& m) {
  bool tem = copiaDoModulo(i, m);
  if (!tem && noWifi(i)) tem = lerDoModulo(i);  // primeira vez: busca no módulo
  String doc;
  {
    Travado t;
    doc = copias[i].doc;
  }
  if (!tem || !doc.length())
    return responder(s, 503, m.ip ? "{\"erro\":\"o Ninho ainda nao conhece os ajustes deste modulo: guarde a senha dele para o Ninho ler\"}"
                                  : "{\"erro\":\"o Ninho ainda nao recebeu os ajustes deste modulo pelo radio: eles chegam na proxima noticia dele\"}");
  responder(s, 200, doc);
}

void salvarConfig(WebServer& s, size_t i, const ModuloRede& m) {
  const String corpo = s.hasArg("plain") ? s.arg("plain") : String();
  JsonDocument novo;
  if (!corpo.length() || corpo.length() > CONFIG_MAXIMA || deserializeJson(novo, corpo) || !novo.is<JsonObject>())
    return responder(s, 400, "{\"erro\":\"ajustes invalidos\"}");
  // Os módulos da base comum (Bem-te-vi, João-de-Barro) mandam só o que mudou: junta com a cópia.
  if (!ehSabia(m.tipo)) {
    JsonDocument antigo;
    String doc;
    {
      Travado t;
      doc = copias[i].doc;
    }
    if (doc.length() && !deserializeJson(antigo, doc))
      for (JsonPairConst kv : novo.as<JsonObjectConst>()) antigo[kv.key()] = kv.value();
    else antigo = novo;
    novo = antigo;
  }
  String final;
  serializeJson(novo, final);
  {
    Travado t;
    Copia& c = copias[i];
    c.doc = final;
    c.host = m.host;
    c.pendente = true;
    c.versao++;
    c.salvo = comum::agora();
    c.erro[0] = 0;
  }
  gravar(i);
  // Wi-Fi: entrega na hora e devolve o que o módulo disse (recusa aparece na tela)
  if (noWifi(i)) {
    const int codigo = entregarPeloWifi(i);
    if (codigo == 200) return responder(s, 200, "{\"ok\":true,\"entregue\":true}");
    if (codigo >= 400 && codigo < 500 && codigo != 401) {
      char erro[64];
      {
        Travado t;
        strlcpy(erro, copias[i].erro, sizeof(erro));
      }
      JsonDocument r;
      r["erro"] = erro;
      String sr;
      serializeJson(r, sr);
      return responder(s, 400, sr);
    }
  }
  responder(s, 200, "{\"ok\":true,\"entregue\":false,\"pendente\":true}");
}

void rotaLer() {
  if (!comum::autorizado()) return;
  JsonDocument doc;
  if (!comum::lerCorpo(doc)) return;
  const int i = doc["i"] | -1;
  if (i < 0 || i >= static_cast<int>(MAX_REDE)) return comum::erro(400, "modulo nao encontrado");
  {
    Travado t;
    if (copias[i].pendente) return comum::erro(400, "ha ajustes esperando para ir ao modulo");
    copias[i].doc = String();
  }
  if (!lerDoModulo(static_cast<size_t>(i))) return comum::erro(400, "o modulo nao respondeu pelo Wi-Fi");
  comum::responderOk();
}

}  // namespace

// ---------------------------------------------------------------- de fora

void configsIniciar() {
  if (!trava) trava = xSemaphoreCreateMutex();
  carregar();
}

bool configsTratar(WebServer& s, size_t i, HTTPMethod metodo, const String& caminho) {
  ModuloRede m;
  uint32_t vistoHa;
  if (i >= MAX_REDE || !moduloCopia(i, m, vistoHa)) return false;
  const String c = caminho.substring(0, caminho.indexOf('?') < 0 ? caminho.length() : caminho.indexOf('?'));
  if (metodo == HTTP_GET && (c == "/" || c == "/index.html")) return servirPagina(s, m), true;
  if (c == "/api/estado" && metodo == HTTP_GET) return servirEstado(s, i, m), true;
  if (c == "/api/config" && metodo == HTTP_GET) return servirConfig(s, i, m), true;
  if (c == "/api/config" && (metodo == HTTP_PUT || metodo == HTTP_POST)) return salvarConfig(s, i, m), true;
  // Entrar: o Ninho já entrou com a senha guardada; a tela só precisa achar que entrou
  if ((c == "/api/sessao" || c == "/api/entrar") && metodo == HTTP_POST) return responder(s, 200, "{\"ok\":true,\"token\":\"pelo-ninho\"}"), true;
  if (c == "/api/hora" && metodo == HTTP_POST && !noWifi(i)) return responder(s, 200, "{\"ok\":true}"), true;  // o Ninho acerta a hora sozinho
  // O resto (comandos, histórico, calibrar...) precisa do módulo ao vivo
  if (!noWifi(i)) return responder(s, 503, "{\"erro\":\"isso precisa do modulo no Wi-Fi; os ajustes funcionam assim mesmo\"}"), true;
  return false;
}

void configsTick() {
  for (size_t i = 0; i < MAX_REDE; i++) {
    ModuloRede m;
    uint32_t vistoHa;
    if (!moduloCopia(i, m, vistoHa)) continue;
    bool pendente;
    uint32_t tentativa, leitura;
    bool tem;
    {
      Travado t;
      if (copias[i].host.length() && copias[i].host != m.host) copias[i] = Copia();
      pendente = copias[i].pendente;
      tentativa = copias[i].ultimaTentativaMs;
      leitura = copias[i].ultimaLeituraMs;
      tem = copias[i].doc.length() > 0;
    }
    if (!noWifi(i)) continue;
    if (pendente && (!tentativa || millis() - tentativa > TENTAR_DE_NOVO_MS)) {
      entregarPeloWifi(i);
      return;  // um por volta: a tarefa também lê os módulos
    }
    if (!pendente && (!tem || !leitura || millis() - leitura > ATUALIZAR_COPIA_MS)) {
      lerDoModulo(i);
      return;
    }
  }
}

void configsEstado(JsonObject e) {
  JsonArray lista = e["configs"].to<JsonArray>();
  Travado t;
  for (size_t i = 0; i < MAX_REDE; i++) {
    const Copia& c = copias[i];
    if (!c.doc.length() && !c.pendente && !c.erro[0]) continue;
    JsonObject o = lista.add<JsonObject>();
    o["i"] = i;
    o["conhecida"] = c.doc.length() > 0;
    o["pendente"] = c.pendente;
    if (c.salvo) o["salvo"] = c.salvo;
    if (c.entregue) o["entregue"] = c.entregue;
    if (c.via[0]) o["via"] = c.via;
    if (c.erro[0]) o["erro"] = c.erro;
  }
}

void configsEsquecer(size_t i) {
  if (i >= MAX_REDE) return;
  {
    Travado t;
    copias[i] = Copia();
  }
  gravar(i);
}

void configsRotas(WebServer& s) { s.on("/api/modulos/config/ler", HTTP_POST, rotaLer); }

bool configRadioPendente(size_t i, String& documento, uint32_t& versao) {
  if (i >= MAX_REDE) return false;
  Travado t;
  if (!copias[i].pendente) return false;
  documento = copias[i].doc;
  versao = copias[i].versao;
  return true;
}

void configRadioRecebida(size_t i, const String& documento) {
  ModuloRede m;
  uint32_t vistoHa;
  if (i >= MAX_REDE || !moduloCopia(i, m, vistoHa) || !documento.length() || documento[0] != '{') return;
  {
    Travado t;
    Copia& c = copias[i];
    if (c.pendente) return;  // o que a pessoa salvou vale mais
    c.doc = documento;
    c.host = m.host;
    c.lida = comum::agora();
  }
  gravar(i);
}

bool configConhecida(size_t i) {
  if (i >= MAX_REDE) return false;
  Travado t;
  return copias[i].doc.length() > 0;
}

void configRadioEntregue(size_t i, uint32_t versao) {
  ModuloRede m;
  uint32_t vistoHa;
  if (i >= MAX_REDE || !moduloCopia(i, m, vistoHa)) return;
  String senhaNova;
  {
    Travado t;
    Copia& c = copias[i];
    if (c.versao != versao) return;  // salvaram de novo no meio: vai a versão nova
    c.pendente = false;
    c.entregue = comum::agora();
    strlcpy(c.via, "radio", sizeof(c.via));
    c.erro[0] = 0;
    senhaNova = tirarSenhas(m.tipo, c.doc);
  }
  if (senhaNova.length()) acessoSenhaTrocada(i, senhaNova);
  gravar(i);
}

}  // namespace ninho
