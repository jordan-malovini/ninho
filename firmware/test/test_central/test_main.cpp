// Testes da tabela de módulos do Ninho:  pio test -e native
#include <unity.h>

#include "Central.h"

using namespace comum;
using namespace ninho;

void setUp() {}
void tearDown() {}

static void solo(uint8_t* m, uint16_t id, uint16_t numero, uint16_t umidade) {
  montarSolo(m, Cabecalho{TipoMensagem::Solo, id, numero, 60}, DadosSolo{umidade, SEM_VALOR, 3900, 1, 0});
}

static void test_guarda_e_ignora_repetida() {
  Central c;
  uint8_t m[TAMANHO_MENSAGEM];
  solo(m, 10, 1, 500);
  TEST_ASSERT_EQUAL(Recebida::Nova, c.receber(m, sizeof(m), 100000));
  TEST_ASSERT_EQUAL(Recebida::Repetida, c.receber(m, sizeof(m), 100005));
  solo(m, 10, 2, 480);
  TEST_ASSERT_EQUAL(Recebida::Nova, c.receber(m, sizeof(m), 101800));
  TEST_ASSERT_EQUAL_UINT32(1, c.quantos());
  const Modulo* x = c.procurar(10, TipoMensagem::Solo);
  TEST_ASSERT_NOT_NULL(x);
  TEST_ASSERT_EQUAL_UINT16(480, x->solo.umidade1_x10);
  TEST_ASSERT_EQUAL_UINT32(101800 - 60, x->medidoEm);
}

static void test_clima_e_vento_na_mesma_linha() {
  Central c;
  uint8_t m[TAMANHO_MENSAGEM];
  montarClima(m, Cabecalho{TipoMensagem::Clima, 2, 5, 0}, DadosClima{254, 600, 10120, 0});
  c.receber(m, sizeof(m), 1000);
  montarVento(m, Cabecalho{TipoMensagem::Vento, 2, 5, 0}, DadosVento{30, 70, 90, 0, 0});
  TEST_ASSERT_EQUAL(Recebida::Nova, c.receber(m, sizeof(m), 1001));
  TEST_ASSERT_EQUAL_UINT32(1, c.quantos());
  const Modulo* x = c.procurar(2, TipoMensagem::Vento);
  TEST_ASSERT_TRUE(x->temClima && x->temVento);
  TEST_ASSERT_EQUAL_INT16(254, x->clima.temperatura_x10);
  TEST_ASSERT_EQUAL_UINT16(70, x->vento.rajada_x10);
}

static void test_mensagem_invalida_e_tabela_cheia() {
  Central c;
  uint8_t m[TAMANHO_MENSAGEM] = {0};
  TEST_ASSERT_EQUAL(Recebida::Invalida, c.receber(m, sizeof(m), 1));
  for (uint16_t id = 1; id <= MAX_MODULOS; id++) {
    solo(m, id, 1, 500);
    TEST_ASSERT_EQUAL(Recebida::Nova, c.receber(m, sizeof(m), 1000));
  }
  solo(m, 99, 1, 500);
  TEST_ASSERT_EQUAL(Recebida::TabelaCheia, c.receber(m, sizeof(m), 1000));
}

static void test_fora_do_ar() {
  Central c;
  uint8_t m[TAMANHO_MENSAGEM];
  solo(m, 1, 1, 500);
  c.receber(m, sizeof(m), 10000);
  const Modulo* x = c.modulo(0);
  TEST_ASSERT_TRUE(c.noAr(*x, 10000 + 3600));
  TEST_ASSERT_FALSE(c.noAr(*x, 10000 + 4 * 3600));
}

int main() {
  UNITY_BEGIN();
  RUN_TEST(test_guarda_e_ignora_repetida);
  RUN_TEST(test_clima_e_vento_na_mesma_linha);
  RUN_TEST(test_mensagem_invalida_e_tabela_cheia);
  RUN_TEST(test_fora_do_ar);
  return UNITY_END();
}
