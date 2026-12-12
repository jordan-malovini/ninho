#include "Hora.h"

#include <stdio.h>

namespace ninho {

int64_t diasDesde1970(int ano, int mes, int dia) {
  // Howard Hinnant, days_from_civil
  ano -= mes <= 2;
  const int64_t era = (ano >= 0 ? ano : ano - 399) / 400;
  const int64_t ano_da_era = ano - era * 400;
  const int64_t dia_do_ano = (153 * (mes + (mes > 2 ? -3 : 9)) + 2) / 5 + dia - 1;
  const int64_t dia_da_era = ano_da_era * 365 + ano_da_era / 4 - ano_da_era / 100 + dia_do_ano;
  return era * 146097 + dia_da_era - 719468;
}

int64_t segundosDoIso(const char* t, int fuso_min_padrao) {
  if (t == nullptr) return -1;
  int ano, mes, dia, h, m, s = 0, lidos = 0;
  if (sscanf(t, "%4d-%2d-%2dT%2d:%2d:%2d%n", &ano, &mes, &dia, &h, &m, &s, &lidos) < 6 || lidos == 0) return -1;
  if (mes < 1 || mes > 12 || dia < 1 || dia > 31 || h > 23 || m > 59 || s > 60) return -1;
  int fuso = fuso_min_padrao;
  const char* resto = t + lidos;
  if (*resto == '.') {  // frações de segundo
    resto++;
    while (*resto >= '0' && *resto <= '9') resto++;
  }
  if (*resto == 'Z') {
    fuso = 0;
  } else if (*resto == '+' || *resto == '-') {
    int fh = 0, fm = 0;
    if (sscanf(resto + 1, "%2d:%2d", &fh, &fm) < 1) return -1;
    fuso = (fh * 60 + fm) * (*resto == '-' ? -1 : 1);
  }
  const int64_t local = diasDesde1970(ano, mes, dia) * 86400 + h * 3600 + m * 60 + s;
  return local - static_cast<int64_t>(fuso) * 60;
}

void isoLocal(uint32_t utc, int fuso_min, char saida[20]) {
  int64_t t = static_cast<int64_t>(utc) + static_cast<int64_t>(fuso_min) * 60;
  int64_t z = t / 86400;
  int64_t seg = t % 86400;
  if (seg < 0) { seg += 86400; z--; }
  // civil_from_days
  z += 719468;
  const int64_t era = (z >= 0 ? z : z - 146096) / 146097;
  const int64_t doe = z - era * 146097;
  const int64_t yoe = (doe - doe / 1460 + doe / 36524 - doe / 146096) / 365;
  const int64_t doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
  const int64_t mp = (5 * doy + 2) / 153;
  const int dia = static_cast<int>(doy - (153 * mp + 2) / 5 + 1);
  const int mes = static_cast<int>(mp < 10 ? mp + 3 : mp - 9);
  const int ano = static_cast<int>(yoe + era * 400 + (mes <= 2));
  snprintf(saida, 20, "%04d-%02d-%02dT%02d:%02d:%02d", ano, mes, dia, static_cast<int>(seg / 3600),
           static_cast<int>(seg % 3600 / 60), static_cast<int>(seg % 60));
}

bool precisaAcertar(int64_t modulo_utc, uint32_t ninho_utc, uint32_t limite_s) {
  if (modulo_utc < 1704067200) return true;  // antes de 2024: o módulo está sem hora
  const int64_t d = modulo_utc - static_cast<int64_t>(ninho_utc);
  return (d < 0 ? -d : d) > static_cast<int64_t>(limite_s);
}

}  // namespace ninho
