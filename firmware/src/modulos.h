// NINHO - módulos achados no Wi-Fi da casa.
//
// Uma tarefa separada (para a página não travar) procura os módulos pelo mDNS
// a cada 5 min (e quando a pessoa pede), guarda a lista na placa e pergunta o
// /api/estado de um módulo por vez. O Ninho entrega esse estado do jeito que
// o módulo mandou; a página entende cada tipo (Sabiá, Sabiá Lite, Bem-te-vi,
// João-de-Barro).
#pragma once

#include <ArduinoJson.h>
#include <WebServer.h>

#include "Rede.h"

namespace ninho {

void modulosIniciar();
// Acrescenta "rede": [{i, tipo, host, nome, ip, visto, no_ar, estado}] em /api/estado.
void modulosEstado(JsonObject e);
// POST /api/modulos/procurar | /nome {i, nome} | /esquecer {i} | /adicionar {endereco, tipo}
void modulosRotas(WebServer& s);

}  // namespace ninho
