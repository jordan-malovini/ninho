// NINHO - lista dos módulos achados no Wi-Fi da casa (lógica pura, testável).
//
// Cada módulo anuncia na rede o nome dele (mDNS: sabia.local, sabialite.local,
// bemtevi.local, joaodebarro.local). O Ninho procura, anota aqui e guarda na
// placa. O tipo sai do nome; cabem até 10 de cada tipo. A posição na lista
// (0 a MAX_REDE-1) é o número do módulo no Ninho e não muda enquanto ele
// não for esquecido.
#pragma once

#include <stddef.h>
#include <stdint.h>

#include "Mensagem.h"

namespace ninho {

enum class TipoModulo : uint8_t { Outro = 0, Sabia = 1, SabiaLite = 2, BemTeVi = 3, JoaoDeBarro = 4, Ninho = 5 };

constexpr uint8_t MAX_POR_TIPO = 10;
constexpr size_t MAX_REDE = 40;
constexpr size_t TAMANHO_HOST = 32;
constexpr size_t TAMANHO_NOME = 32;

// "sabialite", "sabialite-2", "SabiaLite.local" -> SabiaLite. Outro se não for do ecossistema.
TipoModulo tipoDoHost(const char* host);
const char* chaveDoTipo(TipoModulo t);  // "sabia", "sabialite", "bemtevi", "joaodebarro", "ninho", "outro"
TipoModulo tipoDaChave(const char* chave);
// O que cada tipo manda pelo rádio.
TipoModulo tipoDoRadio(comum::TipoMensagem t);
// "radio-<tipo>-<id>": o lugar na lista de quem só falou pelo rádio.
bool soDoRadio(const char* host);
// O número de rádio de um módulo da lista: o que ele publica no /api/estado ("radio_id"),
// o do nome ("joaodebarro-12345", "radio-joaodebarro-12345") ou 1 no Bem-te-vi e no
// Sabiá Lite (no rádio só há um de cada). 0 = não dá para saber.
uint16_t numeroDeRadio(TipoModulo tipo, const char* host, long publicado);

struct ModuloRede {
  bool usado = false;
  TipoModulo tipo = TipoModulo::Outro;
  char host[TAMANHO_HOST] = "";
  char nome[TAMANHO_NOME] = "";  // dado pelo usuário; vazio = usar o host
  uint32_t ip = 0;               // IPv4, byte menos significativo primeiro (como o IPAddress do ESP)
  uint32_t visto = 0;            // última resposta (segundos desde 1970)
  uint16_t radio = 0;            // o número de rádio que ele publicou (não é gravado na placa)
};

enum class Anotado : uint8_t { Novo, Atualizado, Ignorado, TipoCheio, ListaCheia };

class ListaRede {
 public:
  // Anota um módulo achado (ou que respondeu). `indice` recebe a posição.
  // `tipo` Outro = descobrir pelo nome; outro valor = escolhido pela pessoa
  // (módulo adicionado à mão pelo endereço, ex.: "192.168.0.40").
  Anotado anotar(const char* host, uint32_t ip, uint32_t agora, int* indice = nullptr,
                 TipoModulo tipo = TipoModulo::Outro);
  // Põe de volta um módulo guardado na placa, na mesma posição.
  bool restaurar(size_t i, TipoModulo tipo, const char* host, const char* nome);
  void visto(size_t i, uint32_t agora);
  bool renomear(size_t i, const char* nome);
  void definirRadio(size_t i, long publicado);
  // O módulo do Wi-Fi que é o mesmo que fala pelo rádio com este número; -1 = nenhum.
  int doRadio(TipoModulo tipo, uint16_t id) const;
  bool esquecer(size_t i);
  int procurar(const char* host) const;
  size_t quantos() const;
  size_t quantosDoTipo(TipoModulo t) const;
  const ModuloRede* em(size_t i) const;  // nullptr se a posição está livre
  bool noAr(size_t i, uint32_t agora, uint32_t limite_s = 600) const;

 private:
  ModuloRede m_[MAX_REDE];
};

}  // namespace ninho
