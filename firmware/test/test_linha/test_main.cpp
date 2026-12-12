// Testes das linhas do registro:  pio test -e native
#include <math.h>
#include <unity.h>

#include "Linha.h"

using namespace ninho;

void setUp() {}
void tearDown() {}

static void test_monta_linha() {
  char s[96];
  const Valor v[] = {{"umidade", 58.4f}, {"bateria_mv", 3950}, {"estado", NAN}};
  TEST_ASSERT_TRUE(montarLinha(s, sizeof(s), 7 * 60 + 30, "joaodebarro-2", v, 3) > 0);
  TEST_ASSERT_EQUAL_STRING("07:30;joaodebarro-2;umidade=58.4;bateria_mv=3950", s);
  char pequeno[12];
  TEST_ASSERT_EQUAL_UINT32(0, montarLinha(pequeno, sizeof(pequeno), 0, "joaodebarro-2", v, 1));
}

static void test_le_valor() {
  uint16_t minuto;
  float v;
  const char* l = "23:50;bemtevi;temperatura=-2.5;umidade=64;chuva=3.2";
  TEST_ASSERT_TRUE(lerValor(l, "bemtevi", "temperatura", minuto, v));
  TEST_ASSERT_EQUAL_UINT16(23 * 60 + 50, minuto);
  TEST_ASSERT_EQUAL_FLOAT(-2.5f, v);
  TEST_ASSERT_TRUE(lerValor(l, "bemtevi", "chuva", minuto, v));
  TEST_ASSERT_EQUAL_FLOAT(3.2f, v);
  TEST_ASSERT_FALSE(lerValor(l, "bemtevi", "umid", minuto, v));       // só a série inteira
  TEST_ASSERT_FALSE(lerValor(l, "bemtevi-2", "chuva", minuto, v));    // outro módulo
  TEST_ASSERT_FALSE(lerValor("lixo", "bemtevi", "chuva", minuto, v));
  char m[16];
  TEST_ASSERT_TRUE(lerCabecaLinha(l, minuto, m, sizeof(m)));
  TEST_ASSERT_EQUAL_STRING("bemtevi", m);
}

static void test_resumo() {
  Resumo r;
  r.somar(10);
  r.somar(30);
  r.somar(NAN);
  r.somar(20);
  TEST_ASSERT_EQUAL_UINT16(3, r.n);
  TEST_ASSERT_EQUAL_FLOAT(10, r.minimo);
  TEST_ASSERT_EQUAL_FLOAT(30, r.maximo);
  TEST_ASSERT_EQUAL_FLOAT(20, r.media());
}

int main() {
  UNITY_BEGIN();
  RUN_TEST(test_monta_linha);
  RUN_TEST(test_le_valor);
  RUN_TEST(test_resumo);
  return UNITY_END();
}
