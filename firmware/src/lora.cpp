// NINHO - rádio LoRa: o código é o da base comum (comum/firmware/ComumRadio), igual em todos os
// módulos; aqui ficam só os pinos padrão desta placa (include/pinos.h), que dá para trocar em Ajustes.
#include "lora.h"

#include "RadioLora.h"
#include "pinos.h"

namespace ninho {

bool loraIniciar() {
  comum::PinosLora p;
  p.sck = PINO_LORA_SCK;
  p.miso = PINO_LORA_MISO;
  p.mosi = PINO_LORA_MOSI;
  p.cs = PINO_LORA_CS;
  p.dio1 = PINO_LORA_DIO1;
  p.reset = PINO_LORA_RESET;
  p.busy = PINO_LORA_BUSY;
  return comum::loraIniciar(p);
}
void loraAtender(void (*aoReceber)(const uint8_t* m, size_t n)) { comum::loraAtender(aoReceber); }
bool loraEnviar(const uint8_t* m, size_t n) { return comum::loraEnviar(m, n); }
void loraEstado(JsonObject e) { comum::loraEstado(e); }

}  // namespace ninho
