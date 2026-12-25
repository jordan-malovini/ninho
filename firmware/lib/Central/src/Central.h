// NINHO - tabela de módulos da central (lógica pura, testável no computador).
//
// Cada mensagem de rádio que chega (comum::Mensagem) atualiza a linha do
// módulo que mandou. A página lê daqui: sensores de solo, estação e rega.
// Mensagem repetida (mesmo número) é ignorada; módulo sem notícia há mais de
// `foraDoAr_s` aparece como fora do ar, mas a última leitura continua.
#pragma once

#include <stddef.h>
#include <stdint.h>

#include "Mensagem.h"

namespace ninho {

constexpr size_t MAX_MODULOS = 40;  // até 10 de cada tipo pelo rádio

struct Modulo {
  uint16_t id = 0;
  comum::TipoMensagem tipo = comum::TipoMensagem::Solo;
  uint16_t numero = 0;
  uint32_t medidoEm = 0;     // hora da medição (chegada - idade)
  uint32_t recebidas = 0;
  bool usado = false;
  bool temClima = false, temVento = false;  // a estação manda duas mensagens: qual já chegou
  comum::DadosSolo solo{};
  comum::DadosClima clima{};
  comum::DadosVento vento{};
  comum::DadosRega rega{};
};

enum class Recebida : uint8_t { Nova, Repetida, Invalida, TabelaCheia };

class Central {
 public:
  Recebida receber(const uint8_t* m, size_t tamanho, uint32_t agora);
  size_t quantos() const;
  const Modulo* modulo(size_t i) const;            // i de 0 a quantos()-1
  const Modulo* procurar(uint16_t id, comum::TipoMensagem tipo) const;
  bool noAr(const Modulo& m, uint32_t agora, uint32_t foraDoAr_s = 3 * 3600) const {
    return agora - m.medidoEm <= foraDoAr_s;
  }

 private:
  Modulo* linha(uint16_t id, comum::TipoMensagem tipo, bool criar);
  Modulo modulos_[MAX_MODULOS];
};

}  // namespace ninho
