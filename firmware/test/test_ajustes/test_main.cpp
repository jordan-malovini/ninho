// Testes dos ajustes em pedaços pelo rádio (comum/firmware/ComumLogica/src/Ajustes.h):  pio test -e native
#include <unity.h>

#include <string>

#include "Ajustes.h"

using namespace comum;

void setUp() {}
void tearDown() {}

static std::string documento(size_t n) {
  std::string s = "{\"setores\":[";
  while (s.size() < n) s += "{\"nome\":\"Setor\",\"duracaoMin\":35},";
  s.resize(n);
  return s;
}

static void test_crc32_conhecido() {
  const char* t = "123456789";
  TEST_ASSERT_EQUAL_UINT32(0xCBF43926u, crc32(reinterpret_cast<const uint8_t*>(t), 9));
}

static void test_ida_e_volta_sem_perda() {
  const std::string doc = documento(1000);  // 6 pedaços
  TEST_ASSERT_EQUAL_UINT8(6, totalDePedacos(doc.size()));
  Enviador env;
  env.comecar(doc, 7);
  Montador mon;
  uint8_t m[PEDACO_MENSAGEM_MAX], ok[TAMANHO_MENSAGEM];
  int voltas = 0;
  while (env.ativo() && voltas++ < 20) {
    const size_t n = env.proximaMensagem(m, 42, voltas);
    TEST_ASSERT_TRUE(n > 16 && n <= PEDACO_MENSAGEM_MAX);
    Pedaco p;
    TEST_ASSERT_TRUE(lerPedaco(m, n, p));
    TEST_ASSERT_EQUAL_UINT16(42, p.id);
    const uint8_t prox = mon.receber(p);
    montarAjustesOk(ok, 42, voltas, p.transferencia, prox, mon.completo() ? Resultado::Aplicado : Resultado::Seguindo, 0);
    AjustesOk a;
    TEST_ASSERT_TRUE(lerAjustesOk(ok, TAMANHO_MENSAGEM, a));
    env.confirmado(a);
  }
  TEST_ASSERT_EQUAL_INT(6, voltas);
  TEST_ASSERT_TRUE(env.terminou());
  TEST_ASSERT_TRUE(env.resultado() == Resultado::Aplicado);
  TEST_ASSERT_TRUE(mon.completo());
  TEST_ASSERT_TRUE(mon.documento() == doc);
}

static void test_confirmacao_perdida_e_repetido() {
  const std::string doc = documento(500);  // 3 pedaços
  Enviador env;
  env.comecar(doc, 1);
  Montador mon;
  uint8_t m[PEDACO_MENSAGEM_MAX];
  Pedaco p;
  // pedaço 0 chega, mas a confirmação se perde: o mesmo pedaço vai de novo
  size_t n = env.proximaMensagem(m, 5, 1);
  lerPedaco(m, n, p);
  TEST_ASSERT_EQUAL_UINT8(1, mon.receber(p));
  n = env.proximaMensagem(m, 5, 2);
  lerPedaco(m, n, p);
  TEST_ASSERT_EQUAL_UINT8(0, p.parte);
  TEST_ASSERT_EQUAL_UINT8(1, mon.receber(p));  // repetido: não duplica
  AjustesOk a{5, 1, 1, 0, Resultado::Seguindo};
  env.confirmado(a);
  for (uint8_t k = 1; k < 3; k++) {
    n = env.proximaMensagem(m, 5, 10 + k);
    lerPedaco(m, n, p);
    const uint8_t prox = mon.receber(p);
    AjustesOk b{5, 1, prox, 0, mon.completo() ? Resultado::Aplicado : Resultado::Seguindo};
    env.confirmado(b);
  }
  TEST_ASSERT_TRUE(mon.completo());
  TEST_ASSERT_TRUE(mon.documento() == doc);
  TEST_ASSERT_TRUE(env.terminou());
}

static void test_fora_de_ordem_e_crc_errado() {
  const std::string doc = documento(400);
  uint8_t m[PEDACO_MENSAGEM_MAX];
  Pedaco p;
  Montador mon;
  // começar pelo pedaço 1 não vale
  size_t n = montarPedaco(m, 1, 1, 3, doc, 1);
  lerPedaco(m, n, p);
  TEST_ASSERT_EQUAL_UINT8(0, mon.receber(p));
  // documento trocado no caminho: o CRC não confere e nada é aplicado
  for (uint8_t k = 0; k < totalDePedacos(doc.size()); k++) {
    n = montarPedaco(m, 1, 1, 3, doc, k);
    if (k == 1) m[20] ^= 0x55;
    lerPedaco(m, n, p);
    mon.receber(p);
  }
  TEST_ASSERT_FALSE(mon.completo());
  TEST_ASSERT_TRUE(mon.crcErrado());
}

static void test_desiste_sem_resposta() {
  Enviador env;
  env.comecar(documento(300), 2);
  uint8_t m[PEDACO_MENSAGEM_MAX];
  int mandou = 0;
  while (env.proximaMensagem(m, 1, mandou)) mandou++;
  TEST_ASSERT_EQUAL_INT(Enviador::TENTATIVAS, mandou);
  TEST_ASSERT_FALSE(env.ativo());
  TEST_ASSERT_FALSE(env.terminou());
}

static void test_limites() {
  TEST_ASSERT_EQUAL_UINT8(0, totalDePedacos(0));
  TEST_ASSERT_EQUAL_UINT8(0, totalDePedacos(DOCUMENTO_MAX + 1));
  Enviador env;
  env.comecar(std::string(), 1);
  TEST_ASSERT_FALSE(env.ativo());
  uint8_t m[PEDACO_MENSAGEM_MAX];
  Pedaco p;
  TEST_ASSERT_FALSE(lerPedaco(m, 10, p));
  const std::string doc = documento(PEDACO_MAX);  // exatamente 1 pedaço cheio
  const size_t n = montarPedaco(m, 1, 1, 1, doc, 0);
  TEST_ASSERT_EQUAL_UINT32(16 + PEDACO_MAX, n);
  TEST_ASSERT_TRUE(lerPedaco(m, n, p));
  TEST_ASSERT_FALSE(lerPedaco(m, n - 1, p));  // tamanho não bate
}

int main() {
  UNITY_BEGIN();
  RUN_TEST(test_crc32_conhecido);
  RUN_TEST(test_ida_e_volta_sem_perda);
  RUN_TEST(test_confirmacao_perdida_e_repetido);
  RUN_TEST(test_fora_de_ordem_e_crc_errado);
  RUN_TEST(test_desiste_sem_resposta);
  RUN_TEST(test_limites);
  return UNITY_END();
}
