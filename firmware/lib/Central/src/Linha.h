// NINHO - linhas do registro (lógica pura, testável).
//
// Um arquivo por dia (/d/AAAAMMDD.csv). Cada linha é um módulo num horário:
//   HH:MM;modulo;serie=valor;serie=valor...
//   07:30;joaodebarro-2;umidade=58.4;bateria_mv=3950
//   07:30;bemtevi;temperatura=27.4;umidade=64;chuva=3.2
// "modulo" é o nome do módulo na rede (host) ou "radio-<tipo>-<id>".
// Assim cabe qualquer módulo novo sem mudar o formato, e a planilha do Drive
// e a página leem igual.
#pragma once

#include <stddef.h>
#include <stdint.h>

namespace ninho {

struct Valor {
  const char* serie;
  float valor;
};

// Devolve o tamanho escrito (0 se não coube). Valores NaN ficam de fora.
size_t montarLinha(char* saida, size_t tamanho, uint16_t minuto_do_dia, const char* modulo, const Valor* valores, size_t n);
// Lê o horário e, se a linha for do `modulo`, o valor da `serie`. false se não tiver.
bool lerValor(const char* linha, const char* modulo, const char* serie, uint16_t& minuto_do_dia, float& valor);
// Só o horário e o módulo da linha (modulo recebe até `tamanho`-1 letras).
bool lerCabecaLinha(const char* linha, uint16_t& minuto_do_dia, char* modulo, size_t tamanho);

// Resumo de um dia de uma série (para o relatório da semana)
struct Resumo {
  uint16_t n = 0;
  float minimo = 0, maximo = 0, soma = 0;
  void somar(float v);
  float media() const { return n ? soma / n : 0; }
};

}  // namespace ninho
