#include "lora.h"

#include "Ajustes.h"

#include <RadioLib.h>
#include <SPI.h>

#include "Lora.h"
#include "Mensagem.h"
#include "pinos.h"

namespace ninho {

namespace {

SPIClass spiLora(FSPI);
SX1262 radio = new Module(PINO_LORA_CS, PINO_LORA_DIO1, PINO_LORA_RESET, PINO_LORA_BUSY, spiLora);
bool ligado = false;
volatile bool chegou = false;
uint32_t recebidas = 0, enviadas = 0;
float ultimoRssi = 0, ultimoSnr = 0;

void IRAM_ATTR aoPacote() { chegou = true; }

}  // namespace

bool loraIniciar() {
  spiLora.begin(PINO_LORA_SCK, PINO_LORA_MISO, PINO_LORA_MOSI, PINO_LORA_CS);
  // Módulos com cristal compensado (TCXO, ex.: E22, Heltec) pedem 1,8 V; os sem TCXO, 0.
  int16_t r = radio.begin(comum::LORA_FREQUENCIA_MHZ, comum::LORA_BANDA_KHZ, comum::LORA_SF, comum::LORA_CR,
                          comum::LORA_PALAVRA, comum::LORA_POTENCIA_DBM, comum::LORA_PREAMBULO, 1.8f);
  if (r != RADIOLIB_ERR_NONE)
    r = radio.begin(comum::LORA_FREQUENCIA_MHZ, comum::LORA_BANDA_KHZ, comum::LORA_SF, comum::LORA_CR,
                    comum::LORA_PALAVRA, comum::LORA_POTENCIA_DBM, comum::LORA_PREAMBULO, 0.0f);
  if (r != RADIOLIB_ERR_NONE) {
    Serial.printf("[ninho] LoRa nao encontrado (%d): segue sem\n", r);
    return false;
  }
  radio.setDio2AsRfSwitch(true);
  radio.setPacketReceivedAction(aoPacote);
  ligado = radio.startReceive() == RADIOLIB_ERR_NONE;
  Serial.printf("[ninho] LoRa %s em %.1f MHz\n", ligado ? "ouvindo" : "com erro", comum::LORA_FREQUENCIA_MHZ);
  return ligado;
}

void loraAtender(void (*aoReceber)(const uint8_t* m, size_t n)) {
  if (!ligado || !chegou) return;
  chegou = false;
  uint8_t m[comum::PEDACO_MENSAGEM_MAX];
  const size_t n = radio.getPacketLength();
  if (n > 0 && n <= sizeof(m) && radio.readData(m, n) == RADIOLIB_ERR_NONE && n >= comum::TAMANHO_MENSAGEM) {  // maior: pedaço de ajustes
    recebidas++;
    ultimoRssi = radio.getRSSI();
    ultimoSnr = radio.getSNR();
    aoReceber(m, n);
  }
  radio.startReceive();
}

bool loraEnviar(const uint8_t* m, size_t n) {
  if (!ligado) return false;
  const bool ok = radio.transmit(m, n) == RADIOLIB_ERR_NONE;  // ~0,2 s com SF9
  if (ok) enviadas++;
  chegou = false;
  radio.startReceive();
  return ok;
}

void loraEstado(JsonObject e) {
  JsonObject l = e["lora"].to<JsonObject>();
  l["ligado"] = ligado;
  if (!ligado) return;
  l["recebidas"] = recebidas;
  l["enviadas"] = enviadas;
  if (recebidas) {
    l["rssi"] = ultimoRssi;
    l["snr"] = ultimoSnr;
  }
}

}  // namespace ninho
