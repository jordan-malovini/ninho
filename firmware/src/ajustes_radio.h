// NINHO - ajustes pelo rádio (src/ajustes_radio.cpp), com o protocolo em pedaços da base
// comum (comum/firmware/ComumLogica/src/Ajustes.h).
//
// Quando um módulo do rádio dá notícia (uma leitura qualquer):
//   - se há ajustes salvos no Ninho esperando para ele, começa a mandar, um pedaço por vez,
//     cada um confirmado (o João-de-Barro fica acordado até receber tudo);
//   - se o Ninho ainda não tem a cópia dos ajustes dele, pede (Ordem EnviarAjustes) e ele
//     manda os seus em pedaços.
// Vai pelo ESP-NOW e pelo LoRa ao mesmo tempo (quem recebe ignora o pedaço repetido).
#pragma once

#include <stddef.h>
#include <stdint.h>

#include "Central.h"

namespace ninho {

void ajustesRadioNoticia(const Modulo& m);                     // depois de central.receber() == Nova
bool ajustesRadioReceber(const uint8_t* msg, size_t n);         // pedaço ou confirmação; true = era de ajustes
void ajustesRadioTick();                                        // no loop: repete o pedaço sem confirmação

}  // namespace ninho
