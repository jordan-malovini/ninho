#include "Central.h"

namespace ninho {

using comum::TipoMensagem;

// Clima e vento vêm do mesmo Bem-te-vi em duas mensagens: ficam na mesma linha.
static TipoMensagem grupo(TipoMensagem t) { return t == TipoMensagem::Vento ? TipoMensagem::Clima : t; }

Modulo* Central::linha(uint16_t id, TipoMensagem tipo, bool criar) {
  tipo = grupo(tipo);
  for (auto& m : modulos_) if (m.usado && m.id == id && m.tipo == tipo) return &m;
  if (!criar) return nullptr;
  for (auto& m : modulos_) {
    if (!m.usado) {
      m = Modulo{};
      m.usado = true;
      m.id = id;
      m.tipo = tipo;
      return &m;
    }
  }
  return nullptr;
}

Recebida Central::receber(const uint8_t* msg, size_t tamanho, uint32_t agora) {
  comum::Cabecalho c;
  if (!comum::lerCabecalho(msg, tamanho, c)) return Recebida::Invalida;
  if (c.tipo != TipoMensagem::Solo && c.tipo != TipoMensagem::Clima && c.tipo != TipoMensagem::Vento &&
      c.tipo != TipoMensagem::Rega)
    return Recebida::Invalida;  // pareamento e ordens são tratados em outro lugar
  const bool nova = linha(c.id, c.tipo, false) == nullptr;
  Modulo* m = linha(c.id, c.tipo, true);
  if (!m) return Recebida::TabelaCheia;
  // O Bem-te-vi manda clima e vento com números seguidos: só o mesmo número no mesmo tipo é repetição.
  if (!nova && m->numero == c.numero && m->recebidas && c.tipo != TipoMensagem::Vento) return Recebida::Repetida;
  m->numero = c.numero;
  m->medidoEm = agora - c.idade_s;
  m->recebidas++;
  switch (c.tipo) {
    case TipoMensagem::Solo: m->solo = comum::lerSolo(msg); break;
    case TipoMensagem::Clima: m->clima = comum::lerClima(msg); m->temClima = true; break;
    case TipoMensagem::Vento: m->vento = comum::lerVento(msg); m->temVento = true; break;
    case TipoMensagem::Rega: m->rega = comum::lerRega(msg); break;
    default: break;
  }
  return Recebida::Nova;
}

size_t Central::quantos() const {
  size_t n = 0;
  for (const auto& m : modulos_) if (m.usado) n++;
  return n;
}

const Modulo* Central::modulo(size_t i) const {
  for (const auto& m : modulos_) {
    if (!m.usado) continue;
    if (i == 0) return &m;
    i--;
  }
  return nullptr;
}

const Modulo* Central::procurar(uint16_t id, TipoMensagem tipo) const {
  return const_cast<Central*>(this)->linha(id, tipo, false);
}

}  // namespace ninho
