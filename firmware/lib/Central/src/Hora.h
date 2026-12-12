// NINHO - contas de data e hora para acertar o relógio dos módulos (lógica pura, testável).
//
// O Sabiá trabalha com a hora local em texto ("2026-11-07T14:32:10-03:00");
// o João-de-Barro e os módulos da base comum, com segundos desde 1970 (UTC).
#pragma once

#include <stdint.h>

namespace ninho {

// Dias desde 1970-01-01 (calendário gregoriano).
int64_t diasDesde1970(int ano, int mes, int dia);
// "AAAA-MM-DDTHH:MM:SS" com "-03:00", "+01:00" ou "Z" no fim -> segundos UTC.
// Sem fuso no texto, usa `fuso_min_padrao`. Devolve -1 se não entender.
int64_t segundosDoIso(const char* texto, int fuso_min_padrao = 0);
// Segundos UTC -> "AAAA-MM-DDTHH:MM:SS" na hora local (fuso em minutos, ex.: -180).
void isoLocal(uint32_t utc, int fuso_min, char saida[20]);
// Precisa acertar? (relógio do módulo desconhecido ou diferença acima do limite)
bool precisaAcertar(int64_t modulo_utc, uint32_t ninho_utc, uint32_t limite_s = 60);

}  // namespace ninho
