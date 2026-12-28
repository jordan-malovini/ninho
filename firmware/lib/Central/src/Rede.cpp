#include "Rede.h"

#include <ctype.h>
#include <stdlib.h>
#include <string.h>

namespace ninho {

// Compara o começo do host (sem diferenciar maiúsculas) e exige que o nome
// termine ali ou siga com '-', '.', '_' ou um número ("sabia-2", "sabia2").
static bool comeca(const char* host, const char* prefixo) {
  size_t i = 0;
  for (; prefixo[i]; i++) {
    if (tolower(static_cast<unsigned char>(host[i])) != prefixo[i]) return false;
  }
  const char c = host[i];
  return c == 0 || c == '-' || c == '.' || c == '_' || isdigit(static_cast<unsigned char>(c));
}

TipoModulo tipoDoHost(const char* host) {
  if (host == nullptr || host[0] == 0) return TipoModulo::Outro;
  // "sabialite" antes de "sabia": o primeiro começa com o segundo.
  if (comeca(host, "sabialite") || comeca(host, "sabia-lite")) return TipoModulo::SabiaLite;
  if (comeca(host, "sabia")) return TipoModulo::Sabia;
  if (comeca(host, "bemtevi") || comeca(host, "bem-te-vi")) return TipoModulo::BemTeVi;
  if (comeca(host, "joaodebarro") || comeca(host, "joao-de-barro")) return TipoModulo::JoaoDeBarro;
  if (comeca(host, "ninho")) return TipoModulo::Ninho;
  return TipoModulo::Outro;
}

const char* chaveDoTipo(TipoModulo t) {
  switch (t) {
    case TipoModulo::Sabia: return "sabia";
    case TipoModulo::SabiaLite: return "sabialite";
    case TipoModulo::BemTeVi: return "bemtevi";
    case TipoModulo::JoaoDeBarro: return "joaodebarro";
    case TipoModulo::Ninho: return "ninho";
    default: return "outro";
  }
}

TipoModulo tipoDaChave(const char* chave) {
  for (uint8_t t = 1; t <= 5; t++) {
    if (strcmp(chave, chaveDoTipo(static_cast<TipoModulo>(t))) == 0) return static_cast<TipoModulo>(t);
  }
  return TipoModulo::Outro;
}

TipoModulo tipoDoRadio(comum::TipoMensagem t) {
  switch (t) {
    case comum::TipoMensagem::Solo: return TipoModulo::JoaoDeBarro;
    case comum::TipoMensagem::Clima:
    case comum::TipoMensagem::Vento: return TipoModulo::BemTeVi;
    case comum::TipoMensagem::Rega: return TipoModulo::SabiaLite;
    default: return TipoModulo::Outro;
  }
}

bool soDoRadio(const char* host) { return host && strncmp(host, "radio-", 6) == 0; }

uint16_t numeroDeRadio(TipoModulo tipo, const char* host, long publicado) {
  if (publicado > 0 && publicado <= 0xFFFF) return static_cast<uint16_t>(publicado);
  if (soDoRadio(host) || tipo == TipoModulo::JoaoDeBarro) {
    const char* traco = host ? strrchr(host, '-') : nullptr;
    if (!traco || !isdigit(static_cast<unsigned char>(traco[1]))) return 0;
    const unsigned long n = strtoul(traco + 1, nullptr, 10);
    return n <= 0xFFFF ? static_cast<uint16_t>(n) : 0;
  }
  return tipo == TipoModulo::BemTeVi || tipo == TipoModulo::SabiaLite ? 1 : 0;
}

static void copiar(char* destino, size_t tamanho, const char* origem) {
  size_t i = 0;
  for (; origem && origem[i] && i + 1 < tamanho; i++) destino[i] = origem[i];
  destino[i] = 0;
}

// Host sem o ".local" do fim e em minúsculas, para comparar.
static void normalizar(const char* host, char saida[TAMANHO_HOST]) {
  size_t i = 0;
  for (; host[i] && i + 1 < TAMANHO_HOST; i++) saida[i] = static_cast<char>(tolower(static_cast<unsigned char>(host[i])));
  saida[i] = 0;
  char* ponto = strstr(saida, ".local");
  if (ponto) *ponto = 0;
}

int ListaRede::procurar(const char* host) const {
  char h[TAMANHO_HOST];
  normalizar(host, h);
  for (size_t i = 0; i < MAX_REDE; i++) {
    if (m_[i].usado && strcmp(m_[i].host, h) == 0) return static_cast<int>(i);
  }
  return -1;
}

Anotado ListaRede::anotar(const char* host, uint32_t ip, uint32_t agora, int* indice, TipoModulo tipo) {
  if (indice) *indice = -1;
  if (tipo == TipoModulo::Outro) tipo = tipoDoHost(host);
  if (tipo == TipoModulo::Outro || tipo == TipoModulo::Ninho) return Anotado::Ignorado;
  const int i = procurar(host);
  if (i >= 0) {
    m_[i].ip = ip;
    m_[i].visto = agora;
    if (indice) *indice = i;
    return Anotado::Atualizado;
  }
  if (quantosDoTipo(tipo) >= MAX_POR_TIPO) return Anotado::TipoCheio;
  for (size_t k = 0; k < MAX_REDE; k++) {
    if (m_[k].usado) continue;
    m_[k] = ModuloRede{};
    m_[k].usado = true;
    m_[k].tipo = tipo;
    normalizar(host, m_[k].host);
    m_[k].ip = ip;
    m_[k].visto = agora;
    if (indice) *indice = static_cast<int>(k);
    return Anotado::Novo;
  }
  return Anotado::ListaCheia;
}

bool ListaRede::restaurar(size_t i, TipoModulo tipo, const char* host, const char* nome) {
  if (i >= MAX_REDE || tipo == TipoModulo::Outro || !host || !host[0]) return false;
  m_[i] = ModuloRede{};
  m_[i].usado = true;
  m_[i].tipo = tipo;
  normalizar(host, m_[i].host);
  copiar(m_[i].nome, TAMANHO_NOME, nome);
  return true;
}

void ListaRede::visto(size_t i, uint32_t agora) {
  if (i < MAX_REDE && m_[i].usado) m_[i].visto = agora;
}

bool ListaRede::renomear(size_t i, const char* nome) {
  if (i >= MAX_REDE || !m_[i].usado) return false;
  copiar(m_[i].nome, TAMANHO_NOME, nome);
  return true;
}

void ListaRede::definirRadio(size_t i, long publicado) {
  if (i < MAX_REDE && m_[i].usado && publicado > 0 && publicado <= 0xFFFF) m_[i].radio = static_cast<uint16_t>(publicado);
}

int ListaRede::doRadio(TipoModulo tipo, uint16_t id) const {
  if (tipo == TipoModulo::Outro || !id) return -1;
  for (size_t i = 0; i < MAX_REDE; i++) {
    const ModuloRede& m = m_[i];
    if (m.usado && m.tipo == tipo && !soDoRadio(m.host) && numeroDeRadio(tipo, m.host, m.radio) == id) return static_cast<int>(i);
  }
  return -1;
}

bool ListaRede::esquecer(size_t i) {
  if (i >= MAX_REDE || !m_[i].usado) return false;
  m_[i] = ModuloRede{};
  return true;
}

size_t ListaRede::quantos() const {
  size_t n = 0;
  for (const auto& m : m_) if (m.usado) n++;
  return n;
}

size_t ListaRede::quantosDoTipo(TipoModulo t) const {
  size_t n = 0;
  for (const auto& m : m_) if (m.usado && m.tipo == t) n++;
  return n;
}

const ModuloRede* ListaRede::em(size_t i) const { return i < MAX_REDE && m_[i].usado ? &m_[i] : nullptr; }

bool ListaRede::noAr(size_t i, uint32_t agora, uint32_t limite_s) const {
  const ModuloRede* m = em(i);
  return m && m->visto && agora - m->visto <= limite_s;
}

}  // namespace ninho
