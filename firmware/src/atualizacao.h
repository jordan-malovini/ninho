// NINHO - atualizar o firmware de todos os módulos (e do próprio Ninho) pelo Ninho.
//
// O Ninho baixa o firmware mais novo de cada módulo das Releases do GitHub e
// manda direto para o módulo, um por vez, sem guardar (passa de um para o
// outro em pedaços). Cada módulo grava na outra partição e só troca se chegar
// inteiro: se algo falhar, ele continua com a versão de antes.
//
//   POST /api/atualizar-todos  (token) {modulos: [i, ...], ninho: true|false}
//   GET  /api/atualizacoes     andamento: {ocupado, itens: [{i, nome, estado, pct, erro}]}
#pragma once

#include <ArduinoJson.h>
#include <WebServer.h>

namespace ninho {

void atualizacaoRotas(WebServer& s);
void atualizacaoEstado(JsonObject e);  // "atualizando": true enquanto houver fila

}  // namespace ninho
