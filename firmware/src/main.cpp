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
#include "pinos.h"

static ninho::Central central;

// O ESP-NOW chama isto na tarefa do Wi-Fi: só copia; o loop trata.
static constexpr size_t FILA_RADIO = 8;
static uint8_t filaRadio[FILA_RADIO][comum::TAMANHO_MENSAGEM];
static volatile uint8_t filaEntra = 0, filaSai = 0;

static void aoReceber(const esp_now_recv_info_t*, const uint8_t* dados, int tamanho) {
  if (tamanho != static_cast<int>(comum::TAMANHO_MENSAGEM)) return;
  const uint8_t proximo = (filaEntra + 1) % FILA_RADIO;
  if (proximo == filaSai) return;  // cheia: perde esta
  memcpy(filaRadio[filaEntra], dados, comum::TAMANHO_MENSAGEM);
  filaEntra = proximo;
}

static const char* nomeEstado(uint8_t e) {
  static const char* const NOMES[] = {"encharcado", "ideal", "atencao", "critico"};
  return e < 4 ? NOMES[e] : "";
}

static const char* nomeBateria(uint16_t mV) { return mV >= 3800 ? "boa" : mV >= 3500 ? "media" : "fraca"; }

static void preencherEstado(JsonObject e) {
  ninho::modulosEstado(e);
  const uint32_t agora = comum::agora();
  JsonArray modulos = e["modulos"].to<JsonArray>();
  JsonArray solo = e["solo"].to<JsonArray>();
  for (size_t i = 0; i < central.quantos(); i++) {
    const ninho::Modulo& m = *central.modulo(i);
    JsonObject o = modulos.add<JsonObject>();
    o["id"] = m.id;
    o["visto"] = m.medidoEm;
    o["no_ar"] = central.noAr(m, agora);
    char nome[24];
    switch (m.tipo) {
      case comum::TipoMensagem::Solo: {
        o["tipo"] = "solo";
        snprintf(nome, sizeof(nome), "Sensor %u", m.id);
        JsonObject s = solo.add<JsonObject>();
        s["id"] = m.id;
        s["nome"] = nome;
        s["umidade"] = m.solo.umidade1_x10 / 10.0f;
        s["estado"] = nomeEstado(m.solo.estado);
        s["bateria"] = nomeBateria(m.solo.bateria_mV);
        s["tempo"] = m.medidoEm;
        break;
      }
      case comum::TipoMensagem::Clima: {
        o["tipo"] = "clima";
        snprintf(nome, sizeof(nome), "Estação %u", m.id);
        JsonObject c = e["clima"].to<JsonObject>();  // a última estação que falou
        c["temperatura"] = m.clima.temperatura_x10 / 10.0f;
        c["umidade"] = m.clima.umidade_x10 / 10.0f;
        c["pressao"] = m.clima.pressao_x10 / 10.0f;
        c["chuva_hoje_mm"] = m.clima.chuva_x10 / 10.0f;
        c["vento_ms"] = m.vento.vento_x10 / 10.0f;
        c["rajada_ms"] = m.vento.rajada_x10 / 10.0f;
        if (m.vento.direcao != comum::SEM_VALOR) c["direcao_graus"] = m.vento.direcao;
        c["raio_km"] = m.vento.raio_km;
        c["tempo"] = m.medidoEm;
        break;
      }
      case comum::TipoMensagem::Rega: {
        o["tipo"] = "rega";
        snprintf(nome, sizeof(nome), "Sabiá Lite %u", m.id);
        JsonObject r = e["rega"].to<JsonObject>();
        r["bomba"] = m.rega.bomba != 0;
        JsonArray setores = r["setores"].to<JsonArray>();
        JsonArray fila = r["fila"].to<JsonArray>();
        for (uint8_t n = 1; n <= 16; n++) {
          if (m.rega.fila & (1u << (n - 1))) fila.add(n);
        }
        for (uint8_t n = 1; n <= 8; n++) {  // nomes e número de setores virão do Sabiá Lite
          JsonObject s = setores.add<JsonObject>();
          s["n"] = n;
          char ns[12];
          snprintf(ns, sizeof(ns), "Setor %u", n);
          s["nome"] = ns;
          s["ligado"] = m.rega.setor == n;
          s["restante_s"] = m.rega.setor == n ? m.rega.restante_s : 0;
        }
        break;
      }
      default:
        o["tipo"] = "outro";
        snprintf(nome, sizeof(nome), "Módulo %u", m.id);
    }
    o["nome"] = nome;
  }
}

void setup() {
  Serial.begin(115200);
  delay(200);
  Serial.println("\n[ninho] iniciando");
  comum::Ganchos g;
  g.versao = "0.2";
  g.estado = preencherEstado;
  g.rotas = ninho::modulosRotas;
  comum::iniciar(g);
  ninho::modulosIniciar();
  if (esp_now_init() == ESP_OK) {
    esp_now_register_recv_cb(aoReceber);
    Serial.printf("[ninho] ESP-NOW ouvindo (MAC %s)\n", WiFi.macAddress().c_str());
  } else {
    Serial.println("[ninho] ESP-NOW nao iniciou");
  }
}

void loop() {
  comum::atender();
  while (filaSai != filaEntra) {
    const auto r = central.receber(filaRadio[filaSai], comum::TAMANHO_MENSAGEM, comum::agora());
    filaSai = (filaSai + 1) % FILA_RADIO;
    if (r == ninho::Recebida::Nova) Serial.println("[ninho] mensagem recebida");
  }
  delay(2);
}
