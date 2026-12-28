// Testes da lista de módulos do Wi-Fi:  pio test -e native
#include <stdio.h>
#include <unity.h>

#include "Rede.h"

using namespace ninho;

void setUp() {}
void tearDown() {}

static void test_tipo_pelo_nome() {
  TEST_ASSERT_EQUAL(TipoModulo::Sabia, tipoDoHost("sabia"));
  TEST_ASSERT_EQUAL(TipoModulo::Sabia, tipoDoHost("Sabia.local"));
  TEST_ASSERT_EQUAL(TipoModulo::Sabia, tipoDoHost("sabia-2"));
  TEST_ASSERT_EQUAL(TipoModulo::SabiaLite, tipoDoHost("sabialite"));
  TEST_ASSERT_EQUAL(TipoModulo::SabiaLite, tipoDoHost("sabialite3"));
  TEST_ASSERT_EQUAL(TipoModulo::BemTeVi, tipoDoHost("bemtevi"));
  TEST_ASSERT_EQUAL(TipoModulo::JoaoDeBarro, tipoDoHost("joaodebarro-cafe"));
  TEST_ASSERT_EQUAL(TipoModulo::Ninho, tipoDoHost("ninho"));
  TEST_ASSERT_EQUAL(TipoModulo::Outro, tipoDoHost("sabiazinho"));  // não é "sabia" seguido de separador
  TEST_ASSERT_EQUAL(TipoModulo::Outro, tipoDoHost("impressora"));
  TEST_ASSERT_EQUAL(TipoModulo::Outro, tipoDoHost(""));
  TEST_ASSERT_EQUAL_STRING("bemtevi", chaveDoTipo(TipoModulo::BemTeVi));
  TEST_ASSERT_EQUAL(TipoModulo::JoaoDeBarro, tipoDaChave("joaodebarro"));
  TEST_ASSERT_EQUAL(TipoModulo::BemTeVi, tipoDoRadio(comum::TipoMensagem::Vento));
}

static void test_anota_atualiza_e_ignora() {
  ListaRede l;
  int i = -1;
  TEST_ASSERT_EQUAL(Anotado::Novo, l.anotar("sabia.local", 0x3200A8C0, 1000, &i));
  TEST_ASSERT_EQUAL(0, i);
  TEST_ASSERT_EQUAL(Anotado::Atualizado, l.anotar("SABIA", 0x3300A8C0, 1100, &i));
  TEST_ASSERT_EQUAL(0, i);
  TEST_ASSERT_EQUAL_UINT32(0x3300A8C0, l.em(0)->ip);
  TEST_ASSERT_EQUAL_STRING("sabia", l.em(0)->host);
  TEST_ASSERT_EQUAL(Anotado::Ignorado, l.anotar("ninho", 1, 1100));
  TEST_ASSERT_EQUAL(Anotado::Ignorado, l.anotar("tv-da-sala", 1, 1100));
  TEST_ASSERT_EQUAL_UINT32(1, l.quantos());
  TEST_ASSERT_TRUE(l.noAr(0, 1500));
  TEST_ASSERT_FALSE(l.noAr(0, 1100 + 601));
  // Adicionado à mão pelo endereço, com o tipo escolhido pela pessoa
  TEST_ASSERT_EQUAL(Anotado::Novo, l.anotar("192.168.0.40", 0x2800A8C0, 1200, &i, TipoModulo::JoaoDeBarro));
  TEST_ASSERT_EQUAL(TipoModulo::JoaoDeBarro, l.em(i)->tipo);
}

static void test_dez_de_cada_tipo() {
  ListaRede l;
  char host[24];
  for (int n = 1; n <= MAX_POR_TIPO; n++) {
    snprintf(host, sizeof(host), "joaodebarro-%d", n);
    TEST_ASSERT_EQUAL(Anotado::Novo, l.anotar(host, n, 10));
  }
  TEST_ASSERT_EQUAL(Anotado::TipoCheio, l.anotar("joaodebarro-11", 11, 10));
  TEST_ASSERT_EQUAL(Anotado::Novo, l.anotar("bemtevi", 12, 10));  // outro tipo ainda entra
  TEST_ASSERT_EQUAL_UINT32(MAX_POR_TIPO, l.quantosDoTipo(TipoModulo::JoaoDeBarro));
}

static void test_numero_de_radio() {
  TEST_ASSERT_EQUAL_UINT16(12345, numeroDeRadio(TipoModulo::JoaoDeBarro, "joaodebarro-12345", 0));
  TEST_ASSERT_EQUAL_UINT16(7, numeroDeRadio(TipoModulo::JoaoDeBarro, "192.168.0.40", 7));
  TEST_ASSERT_EQUAL_UINT16(0, numeroDeRadio(TipoModulo::JoaoDeBarro, "192.168.0.40", 0));  // endereço: não é o número
  TEST_ASSERT_EQUAL_UINT16(0, numeroDeRadio(TipoModulo::JoaoDeBarro, "joaodebarro", 0));  // firmware antigo
  TEST_ASSERT_EQUAL_UINT16(1, numeroDeRadio(TipoModulo::BemTeVi, "bemtevi", 0));
  TEST_ASSERT_EQUAL_UINT16(1, numeroDeRadio(TipoModulo::SabiaLite, "sabialite", 0));
  TEST_ASSERT_EQUAL_UINT16(0, numeroDeRadio(TipoModulo::Sabia, "sabia", 0));
  TEST_ASSERT_EQUAL_UINT16(300, numeroDeRadio(TipoModulo::JoaoDeBarro, "radio-joaodebarro-300", 0));
  TEST_ASSERT_TRUE(soDoRadio("radio-bemtevi-1"));
  TEST_ASSERT_FALSE(soDoRadio("bemtevi"));
}

static void test_o_mesmo_modulo_no_wifi_e_no_radio() {
  ListaRede l;
  int r = -1, w = -1, outro = -1;
  l.anotar("radio-joaodebarro-12", 0, 10, &r, TipoModulo::JoaoDeBarro);
  TEST_ASSERT_EQUAL(-1, l.doRadio(TipoModulo::JoaoDeBarro, 12));  // o "radio-..." não conta como Wi-Fi
  l.anotar("joaodebarro-13", 1, 10, &outro);
  l.anotar("joaodebarro-12", 2, 10, &w);
  TEST_ASSERT_EQUAL(w, l.doRadio(TipoModulo::JoaoDeBarro, 12));
  TEST_ASSERT_EQUAL(-1, l.doRadio(TipoModulo::BemTeVi, 12));
  int bt = -1;
  l.anotar("192.168.0.41", 3, 10, &bt, TipoModulo::BemTeVi);
  TEST_ASSERT_EQUAL(bt, l.doRadio(TipoModulo::BemTeVi, 1));
  // o número publicado pelo módulo vale mais que o nome
  l.definirRadio(outro, 99);
  TEST_ASSERT_EQUAL(outro, l.doRadio(TipoModulo::JoaoDeBarro, 99));
}

static void test_renomear_esquecer_e_restaurar() {
  ListaRede l;
  l.anotar("bemtevi", 1, 10);
  l.anotar("sabialite", 2, 10);
  TEST_ASSERT_TRUE(l.renomear(1, "Sabiá do quintal"));
  TEST_ASSERT_EQUAL_STRING("Sabiá do quintal", l.em(1)->nome);
  TEST_ASSERT_TRUE(l.esquecer(0));
  TEST_ASSERT_NULL(l.em(0));
  TEST_ASSERT_EQUAL(1, l.procurar("sabialite.local"));  // a posição dos outros não muda
  ListaRede outra;
  TEST_ASSERT_TRUE(outra.restaurar(7, TipoModulo::JoaoDeBarro, "joaodebarro", "Café de cima"));
  TEST_ASSERT_EQUAL(7, outra.procurar("joaodebarro"));
  TEST_ASSERT_FALSE(outra.noAr(7, 100));  // restaurado ainda não respondeu
  TEST_ASSERT_FALSE(outra.restaurar(MAX_REDE, TipoModulo::Sabia, "sabia", ""));
}

int main() {
  UNITY_BEGIN();
  RUN_TEST(test_tipo_pelo_nome);
  RUN_TEST(test_anota_atualiza_e_ignora);
  RUN_TEST(test_dez_de_cada_tipo);
  RUN_TEST(test_renomear_esquecer_e_restaurar);
  RUN_TEST(test_numero_de_radio);
  RUN_TEST(test_o_mesmo_modulo_no_wifi_e_no_radio);
  return UNITY_END();
}
