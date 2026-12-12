// NINHO - rádio LoRa (SX1262), opcional.
//
// Se o módulo de rádio não estiver ligado, o Ninho segue sem LoRa (só ESP-NOW e Wi-Fi).
// Recebe a mesma mensagem de 16 bytes do ESP-NOW e manda as ordens também por aqui.
#pragma once

#include <ArduinoJson.h>
#include <stddef.h>
#include <stdint.h>

namespace ninho {

bool loraIniciar();
// No loop: entrega cada mensagem que chegou.
void loraAtender(void (*aoReceber)(const uint8_t* m, size_t n));
bool loraEnviar(const uint8_t* m, size_t n);
void loraEstado(JsonObject e);

}  // namespace ninho
