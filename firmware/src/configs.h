// NINHO - os ajustes de cada módulo, guardados no Ninho (src/configs.cpp).
//
// Em Ajustes, cada módulo abre a tela de Ajustes DELE (a mesma da página do módulo),
// mas servida pelo Ninho, da memória: a página vem embutida no firmware do Ninho
// (firmware/modulos/, embutir_modulos.py) e os ajustes vêm da cópia guardada aqui.
// Abre na hora, mesmo com o módulo longe, dormindo ou só no rádio.
//
// Salvar grava a cópia no Ninho e entrega ao módulo pelo caminho que houver:
//   - Wi-Fi: na hora (PUT/POST /api/config do módulo, com a senha guardada);
//   - rádio: fica pendente e vai em pedaços quando o módulo der notícia (configRadio*).
// Pendente que não foi pelo Wi-Fi é tentado de novo a cada 2 min. A cópia é
// atualizada pelo Wi-Fi a cada 30 min (se não houver nada pendente).
#pragma once

#include <Arduino.h>
#include <ArduinoJson.h>
#include <WebServer.h>

namespace ninho {

void configsIniciar();
// Trata /m/<i>/<caminho> que o Ninho responde sozinho (página, ajustes, estado, entrar).
// false = não é com ele: o pedido vai ao módulo pelo Wi-Fi (acesso.cpp).
bool configsTratar(WebServer& s, size_t i, HTTPMethod metodo, const String& caminho);
void configsTick();                    // tarefa dos módulos: entregas pendentes e cópias novas
void configsEstado(JsonObject e);      // "configs": [{i, conhecida, pendente, salvo, entregue, via, erro}]
void configsEsquecer(size_t i);        // módulo esquecido: apaga a cópia
void configsRotas(WebServer& s);       // POST /api/modulos/config/ler {i}: lê de novo do módulo

// Rádio: o módulo i tem ajustes esperando? Devolve o documento (JSON) a mandar.
bool configRadioPendente(size_t i, String& documento, uint32_t& versao);
void configRadioEntregue(size_t i, uint32_t versao);  // o módulo confirmou pelo rádio
void configRadioRecebida(size_t i, const String& documento);  // o módulo mandou os ajustes dele
bool configConhecida(size_t i);

}  // namespace ninho
