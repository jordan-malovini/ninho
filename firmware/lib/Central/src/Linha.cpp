#include "Linha.h"

#include <math.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

namespace ninho {

size_t montarLinha(char* s, size_t tam, uint16_t minuto, const char* modulo, const Valor* v, size_t n) {
  int k = snprintf(s, tam, "%02u:%02u;%s", minuto / 60, minuto % 60, modulo);
  if (k < 0 || static_cast<size_t>(k) >= tam) return 0;
  size_t usado = static_cast<size_t>(k);
  for (size_t i = 0; i < n; i++) {
    if (isnan(v[i].valor)) continue;
    char numero[16];
    snprintf(numero, sizeof(numero), "%.2f", static_cast<double>(v[i].valor));
    // tira zeros do fim: 58.40 -> 58.4, 64.00 -> 64
    char* ponto = strchr(numero, '.');
    if (ponto) {
      char* fim = numero + strlen(numero) - 1;
      while (fim > ponto && *fim == '0') *fim-- = 0;
      if (fim == ponto) *fim = 0;
    }
    k = snprintf(s + usado, tam - usado, ";%s=%s", v[i].serie, numero);
    if (k < 0 || usado + static_cast<size_t>(k) >= tam) return 0;
    usado += static_cast<size_t>(k);
  }
  return usado;
}

bool lerCabecaLinha(const char* linha, uint16_t& minuto, char* modulo, size_t tamanho) {
  unsigned h, m;
  if (!linha || sscanf(linha, "%2u:%2u;", &h, &m) != 2 || h > 23 || m > 59 || linha[5] != ';') return false;
  minuto = static_cast<uint16_t>(h * 60 + m);
  const char* ini = linha + 6;
  const char* fim = strchr(ini, ';');
  size_t n = fim ? static_cast<size_t>(fim - ini) : strlen(ini);
  if (n == 0 || n >= tamanho) return false;
  memcpy(modulo, ini, n);
  modulo[n] = 0;
  return true;
}

bool lerValor(const char* linha, const char* modulo, const char* serie, uint16_t& minuto, float& valor) {
  char m[40];
  if (!lerCabecaLinha(linha, minuto, m, sizeof(m)) || strcmp(m, modulo) != 0) return false;
  const size_t ns = strlen(serie);
  for (const char* p = strchr(linha + 6, ';'); p; p = strchr(p + 1, ';')) {
    if (strncmp(p + 1, serie, ns) == 0 && p[1 + ns] == '=') {
      char* fim;
      valor = strtof(p + 2 + ns, &fim);
      return fim != p + 2 + ns;
    }
  }
  return false;
}

void Resumo::somar(float v) {
  if (isnan(v)) return;
  if (n == 0 || v < minimo) minimo = v;
  if (n == 0 || v > maximo) maximo = v;
  soma += v;
  n++;
}

}  // namespace ninho
