// NINHO - registro de todos os módulos, linha do tempo, relatório e Drive.
//
// A cada 10 min (com cartão SD) ou 30 min (só a memória da placa) grava uma
// linha por módulo no arquivo do dia (formato em lib/Central/src/Linha.h).
// Cada módulo continua com o registro completo dele; o do Ninho junta tudo
// num lugar e confere com as planilhas dos módulos no Drive.
//
//   GET /api/historico?serie=<modulo>.<serie>&desde=&ate=   pontos [tempo, valor x10]
//       (também "solo-w<i>", "solo-<id do rádio>" e "temperatura", usadas pelas guias comuns)
//   GET /api/eventos?n=100     linha do tempo (o mais novo primeiro)
//   GET /api/relatorio?dias=7  mínimo, máximo e média de cada série, por dia
//   GET /historico.csv?dias=7  os arquivos dos dias, com a data na frente
#pragma once

#include <ArduinoJson.h>
#include <WebServer.h>

#include "Central.h"

namespace ninho {

void registroIniciar(const Central& radio);
void registroTick();  // no loop
void registroEstado(JsonObject e);
void registroHistorico(const char* serie, uint32_t desde, uint32_t ate, JsonArray pontos);
void registroRotas(WebServer& s);
const char* registroEnviarNuvem();  // nullptr se enviou, ou o erro
void registrarEvento(const char* modulo, const char* texto);

}  // namespace ninho
