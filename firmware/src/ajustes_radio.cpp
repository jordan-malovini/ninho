#include "ajustes_radio.h"

#include <Arduino.h>
#include <esp_now.h>

#include "Ajustes.h"
#include "Base.h"
#include "Rede.h"
#include "configs.h"
#include "lora.h"
#include "modulos.h"

namespace ninho {

namespace {

constexpr uint32_t REPETIR_MS = 1500;               // sem confirmação: manda o mesmo pedaço de novo
constexpr uint32_t PEDIR_COPIA_A_CADA_MS = 10UL * 60 * 1000;
const uint8_t TODOS[6] = {0xFF, 0xFF, 0xFF, 0xFF, 0xFF, 0xFF};

struct Conversa {
  uint16_t id = 0;               // ID do módulo no rádio
  comum::Enviador enviador;      // ajustes do Ninho para o módulo
  uint32_t versao = 0;           // versão (configs) que está indo
  uint32_t ultimoEnvioMs = 0;
  comum::Montador montador;      // ajustes do módulo para o Ninho
  uint32_t pediuCopiaMs = 0;
};
Conversa conversas[MAX_REDE];
uint16_t numero = 0;

void mandar(const uint8_t* m, size_t n) {
  esp_now_send(TODOS, m, n);
  loraEnviar(m, n);
}

void mandarPedaco(size_t i) {
  Conversa& c = conversas[i];
  uint8_t m[comum::PEDACO_MENSAGEM_MAX];
  const size_t n = c.enviador.proximaMensagem(m, c.id, ++numero);
  if (!n) return;
  mandar(m, n);
  c.ultimoEnvioMs = millis();
}

// De qual conversa é esta mensagem? O ID se repete entre tipos (João-de-Barro 1 e
// Bem-te-vi 1), então vale a conversa que está acontecendo: quem está recebendo
// ajustes (confirmação) ou de quem o Ninho pediu os ajustes há pouco (pedaço).
int conversaQueEnvia(uint16_t id) {
  for (size_t i = 0; i < MAX_REDE; i++)
    if (conversas[i].id == id && conversas[i].enviador.ativo()) return static_cast<int>(i);
  return -1;
}
int conversaQuePediu(uint16_t id) {
  int melhor = -1;
  for (size_t i = 0; i < MAX_REDE; i++) {
    const Conversa& c = conversas[i];
    if (c.id != id || !c.pediuCopiaMs || millis() - c.pediuCopiaMs > 5UL * 60 * 1000) continue;
    if (melhor < 0 || c.pediuCopiaMs > conversas[melhor].pediuCopiaMs) melhor = static_cast<int>(i);
  }
  return melhor;
}

}  // namespace

void ajustesRadioNoticia(const Modulo& m) {
  const int i = moduloDoRadio(tipoDoRadio(m.tipo), m.id);
  if (i < 0) return;
  Conversa& c = conversas[i];
  c.id = m.id;
  if (c.enviador.ativo()) return;  // já está mandando
  String doc;
  uint32_t versao;
  if (configRadioPendente(static_cast<size_t>(i), doc, versao)) {
    c.versao = versao;
    c.enviador.comecar(std::string(doc.c_str(), doc.length()), static_cast<uint8_t>(versao & 0xFF));
    Serial.printf("[ninho] ajustes -> modulo %u pelo radio: %u pedacos\n", m.id, c.enviador.total());
    mandarPedaco(static_cast<size_t>(i));
    return;
  }
  // Ainda sem a cópia dos ajustes dele: pede (no máximo a cada 10 min)
  if (!configConhecida(static_cast<size_t>(i)) && (!c.pediuCopiaMs || millis() - c.pediuCopiaMs > PEDIR_COPIA_A_CADA_MS)) {
    c.pediuCopiaMs = millis();
    comum::DadosOrdem o{};
    o.para = m.id;
    o.pedido = comum::Pedido::EnviarAjustes;
    o.prazo_min = 2;
    uint8_t msg[comum::TAMANHO_MENSAGEM];
    comum::montarOrdem(msg, comum::Cabecalho{comum::TipoMensagem::Ordem, 0, ++numero, 0}, o);
    mandar(msg, sizeof(msg));
  }
}

bool ajustesRadioReceber(const uint8_t* msg, size_t n) {
  comum::AjustesOk ok;
  if (comum::lerAjustesOk(msg, n, ok)) {
    if (ok.direcao != 0) return true;
    const int i = conversaQueEnvia(ok.id);
    if (i < 0) return true;
    Conversa& c = conversas[i];
    c.enviador.confirmado(ok);
    if (c.enviador.terminou()) {
      configRadioEntregue(static_cast<size_t>(i), c.versao);
      Serial.printf("[ninho] ajustes entregues ao modulo %u pelo radio\n", ok.id);
    } else if (c.enviador.ativo()) {
      mandarPedaco(static_cast<size_t>(i));
    }
    return true;
  }
  comum::Pedaco p;
  if (comum::lerPedaco(msg, n, p)) {  // o módulo mandando os ajustes dele
    const int i = conversaQuePediu(p.id);
    if (i < 0) return true;
    Conversa& c = conversas[i];
    const uint8_t proximo = c.montador.receber(p);
    uint8_t resp[comum::TAMANHO_MENSAGEM];
    comum::montarAjustesOk(resp, p.id, ++numero, p.transferencia, proximo,
                           c.montador.completo() ? comum::Resultado::Aplicado
                           : c.montador.crcErrado() ? comum::Resultado::CrcErrado : comum::Resultado::Seguindo, 1);
    mandar(resp, sizeof(resp));
    if (c.montador.completo()) {
      configRadioRecebida(static_cast<size_t>(i), String(c.montador.documento().c_str()));
      c.montador.limpar();
    }
    return true;
  }
  return false;
}

void ajustesRadioTick() {
  for (size_t i = 0; i < MAX_REDE; i++) {
    Conversa& c = conversas[i];
    if (c.enviador.ativo() && millis() - c.ultimoEnvioMs > REPETIR_MS) mandarPedaco(i);
  }
}

}  // namespace ninho
