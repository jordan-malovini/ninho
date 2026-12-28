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

// Para as outras partes do Ninho (acesso.cpp):
// endereço e tipo de um módulo da lista; false se a posição está livre ou ele sumiu.
int moduloDoRadio(TipoModulo tipo, uint16_t id);  // lugar na lista de quem falou pelo rádio (-1 = não deu)
int moduloDoRadioExistente(TipoModulo tipo, uint16_t id);  // o mesmo, sem criar (-1 = não está)
// O nome de um João-de-Barro, igual pelo Wi-Fi e pelo rádio: o dado no Ninho, o dos ajustes dele
// ou "Sensor <número de rádio>". É por ele que o Sabiá Lite liga o setor ao sensor.
String nomeDoSensor(size_t i);
bool moduloAlvo(size_t i, IPAddress& ip, TipoModulo& tipo);
// Cópia de um módulo da lista e há quantos segundos respondeu (UINT32_MAX = nunca).
bool moduloCopia(size_t i, ModuloRede& copia, uint32_t& vistoHa);
// Cópia do último /api/estado do módulo (vazio se nunca respondeu).
String moduloEstadoBruto(size_t i);

}  // namespace ninho
