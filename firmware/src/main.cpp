// NINHO - central do ecossistema.
//
// Rede própria + Wi-Fi da casa e a página com todas as guias (base comum).
// Acha os módulos de dois jeitos:
//  - no Wi-Fi da casa (mDNS), e lê o /api/estado de cada um (src/modulos.cpp);
//  - pelo rádio: ESP-NOW (o rádio Wi-Fi que todo ESP32 já tem) e, depois, LoRa,
//    com a mesma mensagem de 16 bytes.
#include <Arduino.h>
#include <WiFi.h>
#include <esp_now.h>

#include "Base.h"
#include "Central.h"
#include "modulos.h"
#include "registro.h"
#include "lora.h"
#include "acesso.h"
#include "ajustes_radio.h"
#include "Ajustes.h"
#include "configs.h"
#include "atualizacao.h"
#include "RadioLora.h"
#include "RadioPerto.h"
#include "pinos.h"

static ninho::Central central;

// O ESP-NOW chama isto na tarefa do Wi-Fi: só copia; o loop trata.
// A mensagem comum tem 16 bytes; um pedaço de ajustes tem até PEDACO_MENSAGEM_MAX.
static constexpr size_t FILA_RADIO = 8;
static uint8_t filaRadio[FILA_RADIO][comum::PEDACO_MENSAGEM_MAX];
static uint8_t filaTamanho[FILA_RADIO];
static volatile uint8_t filaEntra = 0, filaSai = 0;

static void aoReceber(const esp_now_recv_info_t*, const uint8_t* dados, int tamanho) {
  if (tamanho < static_cast<int>(comum::TAMANHO_MENSAGEM) || tamanho > static_cast<int>(comum::PEDACO_MENSAGEM_MAX)) return;
  const uint8_t proximo = (filaEntra + 1) % FILA_RADIO;
  if (proximo == filaSai) return;  // cheia: perde esta
  memcpy(filaRadio[filaEntra], dados, tamanho);
  filaTamanho[filaEntra] = static_cast<uint8_t>(tamanho);
  filaEntra = proximo;
}

static void responderAoSensor(uint16_t id);  // logo abaixo de enviarOrdem

// Uma mensagem de rádio (ESP-NOW ou LoRa): ajustes em pedaços, ou leitura de um módulo.
static ninho::Recebida tratarRadio(const uint8_t* m, size_t n) {
  if (ninho::ajustesRadioReceber(m, n)) return ninho::Recebida::Nova;
  const ninho::Recebida r = central.receber(m, n, comum::agora());
  comum::Cabecalho c{};
  if ((r != ninho::Recebida::Nova && r != ninho::Recebida::Repetida) || !comum::lerCabecalho(m, n, c)) return r;
  if (r == ninho::Recebida::Nova)
    if (const ninho::Modulo* mod = central.procurar(c.id, c.tipo)) ninho::ajustesRadioNoticia(*mod);
  // O João-de-Barro escuta depois de mandar: responde já com a hora e a leitura antes da rega. À repetida
  // também, porque a primeira pode ter chegado por um canal vizinho e a resposta se perdido.
  if (c.tipo == comum::TipoMensagem::Solo) responderAoSensor(c.id);
  return r;
}

static const char* nomeEstado(uint8_t e) {
  static const char* const NOMES[] = {"encharcado", "ideal", "atencao", "critico"};
  return e < 4 ? NOMES[e] : "";
}

static const char* nomeBateria(uint16_t mV) { return mV >= 3800 ? "boa" : mV >= 3500 ? "media" : "fraca"; }

// Sensor com defeito (fio solto) ou sem leitura: não vale como umidade.
static bool soloComDefeito(const comum::DadosSolo& s) { return s.umidade1_x10 == comum::SEM_VALOR || (s.avisos & 4); }
static constexpr uint16_t SEM_BATERIA_mV = 2500;  // abaixo disso é o divisor não ligado, não a bateria
static constexpr uint32_t REGA_VALE_S = 10 * 60;  // o Sabiá Lite avisa a cada 2 min

static void preencherClima(JsonObject c, const ninho::Modulo& m) {
  if (m.temClima) {
    if (m.clima.temperatura_x10 != comum::SEM_TEMPERATURA) c["temperatura"] = m.clima.temperatura_x10 / 10.0f;
    if (m.clima.umidade_x10 != comum::SEM_VALOR) c["umidade"] = m.clima.umidade_x10 / 10.0f;
    if (m.clima.pressao_x10 != comum::SEM_VALOR) c["pressao"] = m.clima.pressao_x10 / 10.0f;
    if (m.clima.chuva_x10 != comum::SEM_VALOR) c["chuva_hoje_mm"] = m.clima.chuva_x10 / 10.0f;
  }
  if (m.temVento) {
    if (m.vento.vento_x10 != comum::SEM_VALOR) c["vento_ms"] = m.vento.vento_x10 / 10.0f;
    if (m.vento.rajada_x10 != comum::SEM_VALOR) c["rajada_ms"] = m.vento.rajada_x10 / 10.0f;
    if (m.vento.direcao != comum::SEM_VALOR) c["direcao_graus"] = m.vento.direcao;
    if (m.vento.raio_km != comum::SEM_DETECTOR_RAIO) c["raio_km"] = m.vento.raio_km;
  }
  c["tempo"] = m.medidoEm;
}

// Aviso antigo não é rega acontecendo agora: depois de 10 min sem notícia, nada aparece ligado.
static void preencherRega(JsonObject r, const ninho::Modulo& m, uint32_t agora) {
  const uint32_t passou = agora > m.medidoEm ? agora - m.medidoEm : 0;
  const bool recente = passou <= REGA_VALE_S;
  const uint16_t resta = recente && m.rega.restante_s > passou ? m.rega.restante_s - passou : 0;
  const uint8_t setor = resta ? m.rega.setor : 0;
  r["id"] = m.id;
  r["via"] = "radio";
  r["recente"] = recente;
  r["idade_s"] = passou;
  r["bomba"] = setor && m.rega.bomba != 0;
  JsonArray setores = r["setores"].to<JsonArray>();
  JsonArray fila = r["fila"].to<JsonArray>();
  for (uint8_t n = 1; recente && n <= 16; n++) {
    if (m.rega.fila & (1u << (n - 1))) fila.add(n);
  }
  for (uint8_t n = 1; n <= 8; n++) {  // nomes e número de setores virão do Sabiá Lite
    JsonObject s = setores.add<JsonObject>();
    s["n"] = n;
    char ns[12];
    snprintf(ns, sizeof(ns), "Setor %u", n);
    s["nome"] = ns;
    s["ligado"] = setor == n;
    s["restante_s"] = setor == n ? resta : 0;
  }
}

static void preencherEstado(JsonObject e) {
  ninho::modulosEstado(e);
  ninho::configsEstado(e);
  ninho::registroEstado(e);
  ninho::loraEstado(e);
  ninho::atualizacaoEstado(e);
  const uint32_t agora = comum::agora();
  JsonArray modulos = e["modulos"].to<JsonArray>();
  JsonArray solo = e["solo"].to<JsonArray>();
  const ninho::Modulo* clima = nullptr;  // o mais recente de cada
  const ninho::Modulo* rega = nullptr;
  int climaW = -1, regaW = -1;
  for (size_t i = 0; i < central.quantos(); i++) {
    const ninho::Modulo& m = *central.modulo(i);
    JsonObject o = modulos.add<JsonObject>();
    o["id"] = m.id;
    o["visto"] = m.medidoEm;
    o["no_ar"] = central.noAr(m, agora);
    // O lugar na lista ("w"): o mesmo módulo no Wi-Fi, se houver, para a página mostrar um só.
    const int w = ninho::moduloDoRadioExistente(ninho::tipoDoRadio(m.tipo), m.id);
    if (w >= 0) o["w"] = w;
    char nome[24];
    switch (m.tipo) {
      case comum::TipoMensagem::Solo: {
        o["tipo"] = "solo";
        snprintf(nome, sizeof(nome), "Sensor %u", m.id);
        JsonObject s = solo.add<JsonObject>();
        s["id"] = m.id;
        if (w >= 0) s["w"] = w;
        s["nome"] = w >= 0 ? ninho::nomeDoSensor(w) : String(nome);
        if (soloComDefeito(m.solo)) {
          s["falha"] = true;
        } else {
          s["umidade"] = m.solo.umidade1_x10 / 10.0f;
          s["estado"] = nomeEstado(m.solo.estado);
        }
        if (m.solo.bateria_mV >= SEM_BATERIA_mV) s["bateria"] = nomeBateria(m.solo.bateria_mV);
        s["tempo"] = m.medidoEm;
        break;
      }
      case comum::TipoMensagem::Clima:
        o["tipo"] = "clima";
        snprintf(nome, sizeof(nome), "Estação %u", m.id);
        if (!clima || m.medidoEm > clima->medidoEm) clima = &m, climaW = w;
        break;
      case comum::TipoMensagem::Rega:
        o["tipo"] = "rega";
        snprintf(nome, sizeof(nome), "Sabiá Lite %u", m.id);
        if (!rega || m.medidoEm > rega->medidoEm) rega = &m, regaW = w;
        break;
      default:
        o["tipo"] = "outro";
        snprintf(nome, sizeof(nome), "Módulo %u", m.id);
    }
    o["nome"] = nome;
  }
  if (clima) {
    JsonObject c = e["clima"].to<JsonObject>();
    preencherClima(c, *clima);
    c["id"] = clima->id;
    if (climaW >= 0) c["w"] = climaW;
  }
  if (rega) {
    JsonObject r = e["rega"].to<JsonObject>();
    preencherRega(r, *rega, agora);
    if (regaW >= 0) r["w"] = regaW;
  }
}

// Ordens curtas pelo rádio (Sabiá Lite sem Wi-Fi): enviadas 3 vezes com o mesmo
// número; quem recebe faz uma vez só e descarta depois do prazo.
static uint16_t numeroOrdem = 0;

static bool enviarOrdem(const comum::DadosOrdem& d) {
  uint8_t m[comum::TAMANHO_MENSAGEM];
  if (++numeroOrdem == 0) numeroOrdem = 1;  // 0 = "sem número" para quem recebe
  comum::montarOrdem(m, comum::Cabecalho{comum::TipoMensagem::Ordem, 0, numeroOrdem, 0}, d);
  bool ok = false;
  for (int vez = 0; vez < 3; vez++) {
    ok |= comum::pertoEnviar(m, sizeof(m));
    delay(30);
  }
  ok |= ninho::loraEnviar(m, sizeof(m));  // e pelo LoRa, para quem está longe
  return ok;
}

// O nome de um João-de-Barro do rádio (o mesmo que ele teria pelo Wi-Fi: modulos.h)
static void nomeDoSensorRadio(uint16_t id, char* nome, size_t tamanho) {
  snprintf(nome, tamanho, "Sensor %u", id);
  const int k = ninho::moduloDoRadio(ninho::TipoModulo::JoaoDeBarro, id);
  if (k >= 0) {
    const String dado = ninho::nomeDoSensor(k);
    if (dado.length()) snprintf(nome, tamanho, "%s", dado.c_str());
  }
}

static void responderAoSensor(uint16_t id) {
  if (!comum::horaValida()) return;
  comum::DadosOrdem h{};
  h.para = id;
  h.pedido = comum::Pedido::Hora;
  h.prazo_min = 1;
  h.hora = comum::agora();
  enviarOrdem(h);
  char nome[ninho::TAMANHO_NOME];
  nomeDoSensorRadio(id, nome, sizeof(nome));
  if (const uint32_t quando = ninho::acessoLeituraPedida(nome)) {
    comum::DadosOrdem l{};
    l.para = id;
    l.pedido = comum::Pedido::LerAs;
    l.prazo_min = 1;
    l.hora = quando;
    enviarOrdem(l);
  }
}

// POST /api/rega/radio {id, acao: "ligar"|"parar"|"pararTudo"|"programa"|"chuva", setor, minutos, programa, dias}
static void rotaRegaRadio() {
  if (!comum::autorizado()) return;
  JsonDocument doc;
  if (!comum::lerCorpo(doc)) return;
  comum::DadosOrdem d{};
  d.para = doc["id"] | comum::PARA_TODOS;
  d.prazo_min = 2;  // ordem de rega velha não vale
  const char* acao = doc["acao"] | "";
  const int setor = doc["setor"] | 0, minutos = doc["minutos"] | 0, programa = doc["programa"] | 0, dias = doc["dias"] | 0;
  if (!strcmp(acao, "ligar")) {
    if (setor < 1 || setor > 16 || minutos < 1 || minutos > 240) return comum::erro(400, "setor ou tempo inválido");
    d.pedido = comum::Pedido::Ligar;
    d.valor1 = static_cast<uint8_t>(setor);
    d.valor2 = static_cast<uint16_t>(minutos);
  } else if (!strcmp(acao, "parar")) {
    if (setor < 1 || setor > 16) return comum::erro(400, "setor inválido");
    d.pedido = comum::Pedido::Parar;
    d.valor1 = static_cast<uint8_t>(setor);
  } else if (!strcmp(acao, "pararTudo")) {
    d.pedido = comum::Pedido::PararTudo;
    d.prazo_min = 0;  // parar sempre vale
  } else if (!strcmp(acao, "programa")) {
    if (programa < 0 || programa > 2) return comum::erro(400, "programa inválido");
    d.pedido = comum::Pedido::Programa;
    d.valor1 = static_cast<uint8_t>(programa);
  } else if (!strcmp(acao, "chuva")) {
    if (dias < 0 || dias > 14) return comum::erro(400, "dias inválidos");
    d.pedido = comum::Pedido::Chuva;
    d.valor1 = static_cast<uint8_t>(dias);
    d.prazo_min = 0;
  } else {
    return comum::erro(400, "ação desconhecida");
  }
  if (!enviarOrdem(d)) return comum::erro(500, "o rádio não enviou");
  comum::responderOk();
}

static void rotas(WebServer& s) {
  ninho::modulosRotas(s);
  ninho::configsRotas(s);
  ninho::registroRotas(s);
  ninho::atualizacaoRotas(s);
  s.on("/api/rega/radio", HTTP_POST, rotaRegaRadio);
}

void setup() {
  Serial.begin(115200);
  delay(200);
  Serial.println("\n[ninho] iniciando");
  comum::Ganchos g;
  g.versao = "0.5";
  g.estado = preencherEstado;
  g.rotas = rotas;
  g.historico = ninho::registroHistorico;
  g.enviarNuvem = ninho::registroEnviarNuvem;
  g.lerAjustes = [](JsonObject c) { comum::loraLerConfig(c); };          // pinos do rádio LoRa (ComumRadio)
  g.gravarAjustes = [](JsonVariantConst c) { return comum::loraAplicarConfig(c); };
  // O Ninho fica na tomada: sem a economia de energia do Wi-Fi, que desliga o rádio entre os avisos do
  // roteador e faz perder as mensagens ESP-NOW dos outros módulos (quando a rede própria é desligada).
  WiFi.setSleep(false);
  comum::iniciar(g);
  ninho::configsIniciar();  // antes da tarefa dos módulos
  ninho::modulosIniciar();
  ninho::registroIniciar(central);
  if (esp_now_init() == ESP_OK) {
    esp_now_register_recv_cb(aoReceber);  // para mandar: comum::pertoEnviar (RadioPerto.h)
    numeroOrdem = static_cast<uint16_t>(esp_random());  // depois de reiniciar, não repete os números já usados
    Serial.printf("[ninho] ESP-NOW ouvindo (MAC %s)\n", WiFi.macAddress().c_str());
  } else {
    Serial.println("[ninho] ESP-NOW nao iniciou");
  }
  ninho::loraIniciar();
}

// A estação que falou pelo rádio por último, para o Ninho repassar aos Sabiá Lite.
static void climaDoRadio() {
  static uint32_t ultimo = 0;
  if (millis() - ultimo < 60000) return;
  ultimo = millis();
  const uint32_t agora = comum::agora();
  const ninho::Modulo* melhor = nullptr;
  for (size_t i = 0; i < central.quantos(); i++) {
    const ninho::Modulo* m = central.modulo(i);
    if (m->tipo == comum::TipoMensagem::Clima && central.noAr(*m, agora, 15 * 60) && (!melhor || m->medidoEm > melhor->medidoEm)) melhor = m;
  }
  if (!melhor) return;
  ninho::ClimaRepasse c;
  if (melhor->temClima) {
    if (melhor->clima.temperatura_x10 != comum::SEM_TEMPERATURA) c.temperatura = melhor->clima.temperatura_x10 / 10.0f;
    if (melhor->clima.umidade_x10 != comum::SEM_VALOR) c.umidade = melhor->clima.umidade_x10 / 10.0f;
    if (melhor->clima.pressao_x10 != comum::SEM_VALOR) c.pressao = melhor->clima.pressao_x10 / 10.0f;
    if (melhor->clima.chuva_x10 != comum::SEM_VALOR) c.chuvaHojeMm = melhor->clima.chuva_x10 / 10.0f;
  }
  if (melhor->temVento) {
    if (melhor->vento.vento_x10 != comum::SEM_VALOR) c.ventoMs = melhor->vento.vento_x10 / 10.0f;
    if (melhor->vento.rajada_x10 != comum::SEM_VALOR) c.rajadaMs = melhor->vento.rajada_x10 / 10.0f;
  }
  ninho::acessoClimaDoRadio(c, agora > melhor->medidoEm ? agora - melhor->medidoEm : 0);
}

// Os João-de-Barro que falam pelo rádio, para o Ninho repassar aos Sabiá Lite junto com o clima.
// O nome é o da lista do Ninho (o que a pessoa deu), ou "Sensor <id>".
static void soloDoRadio() {
  static uint32_t ultimo = 0;
  if (millis() - ultimo < 60000) return;
  ultimo = millis();
  const uint32_t agora = comum::agora();
  JsonDocument d;
  JsonArray lista = d.to<JsonArray>();
  for (size_t i = 0; i < central.quantos(); i++) {
    const ninho::Modulo* m = central.modulo(i);
    if (m->tipo != comum::TipoMensagem::Solo || !central.noAr(*m, agora, 3 * 3600)) continue;
    JsonObject s = lista.add<JsonObject>();
    char nome[ninho::TAMANHO_NOME];
    nomeDoSensorRadio(m->id, nome, sizeof(nome));
    s["nome"] = nome;
    if (soloComDefeito(m->solo)) {
      s["falha"] = true;  // some da lista se for a notícia mais nova dele
    } else {
      s["umidade"] = m->solo.umidade1_x10 / 10.0f;
      s["estado"] = nomeEstado(m->solo.estado);  // a faixa pelos limites do sensor (o rádio não manda os limites)
    }
    s["idade_s"] = agora > m->medidoEm ? agora - m->medidoEm : 0;
  }
  String texto;
  serializeJson(d, texto);
  ninho::acessoSoloDoRadio(texto);
}

void loop() {
  comum::atender();
  climaDoRadio();
  soloDoRadio();
  ninho::ajustesRadioTick();
  ninho::registroTick();
  ninho::loraAtender([](const uint8_t* m, size_t n) {
    if (tratarRadio(m, n) == ninho::Recebida::Nova) Serial.println("[ninho] mensagem LoRa recebida");
  });
  while (filaSai != filaEntra) {
    const auto r = tratarRadio(filaRadio[filaSai], filaTamanho[filaSai]);
    filaSai = (filaSai + 1) % FILA_RADIO;
    if (r == ninho::Recebida::Nova) Serial.println("[ninho] mensagem recebida");
  }
  delay(2);
}
