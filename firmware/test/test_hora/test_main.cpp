// Testes das contas de hora:  pio test -e native
#include <unity.h>

#include "Hora.h"

using namespace ninho;

void setUp() {}
void tearDown() {}

static void test_dias() {
  TEST_ASSERT_EQUAL_INT64(0, diasDesde1970(1970, 1, 1));
  TEST_ASSERT_EQUAL_INT64(19723, diasDesde1970(2024, 1, 1));
  TEST_ASSERT_EQUAL_INT64(19782, diasDesde1970(2024, 2, 29));
}

static void test_iso_para_segundos() {
  // 2026-11-07T14:32:10-03:00 = 17:32:10 UTC
  const int64_t esperado = diasDesde1970(2026, 11, 7) * 86400 + 17 * 3600 + 32 * 60 + 10;
  TEST_ASSERT_EQUAL_INT64(esperado, segundosDoIso("2026-11-07T14:32:10-03:00"));
  TEST_ASSERT_EQUAL_INT64(esperado, segundosDoIso("2026-11-07T17:32:10Z"));
  TEST_ASSERT_EQUAL_INT64(esperado, segundosDoIso("2026-11-07T14:32:10", -180));
  TEST_ASSERT_EQUAL_INT64(esperado, segundosDoIso("2026-11-07T18:32:10+01:00"));
  TEST_ASSERT_EQUAL_INT64(-1, segundosDoIso("ontem"));
  TEST_ASSERT_EQUAL_INT64(-1, segundosDoIso(nullptr));
}

static void test_segundos_para_iso_local() {
  char t[20];
  const uint32_t utc = static_cast<uint32_t>(diasDesde1970(2026, 1, 1) * 86400 + 2 * 3600);  // 02:00 UTC
  isoLocal(utc, -180, t);
  TEST_ASSERT_EQUAL_STRING("2025-12-31T23:00:00", t);
  isoLocal(utc, 0, t);
  TEST_ASSERT_EQUAL_STRING("2026-01-01T02:00:00", t);
  TEST_ASSERT_EQUAL_INT64(utc, segundosDoIso("2025-12-31T23:00:00", -180));
}

static void test_precisa_acertar() {
  TEST_ASSERT_TRUE(precisaAcertar(0, 1800000000));
  TEST_ASSERT_FALSE(precisaAcertar(1800000030, 1800000000));
  TEST_ASSERT_TRUE(precisaAcertar(1800000100, 1800000000));
  TEST_ASSERT_TRUE(precisaAcertar(1799999000, 1800000000));
}

int main() {
  UNITY_BEGIN();
  RUN_TEST(test_dias);
  RUN_TEST(test_iso_para_segundos);
  RUN_TEST(test_segundos_para_iso_local);
  RUN_TEST(test_precisa_acertar);
  return UNITY_END();
}
