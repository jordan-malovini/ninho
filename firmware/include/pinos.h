// NINHO - pinos (ESP32-S3). Ainda não testado na placa.
#pragma once

#include <stdint.h>

// Módulo LoRa 915 MHz (SX1262) no SPI. Ainda sem uso no firmware.
constexpr int8_t PINO_LORA_SCK = 12;
constexpr int8_t PINO_LORA_MISO = 13;
constexpr int8_t PINO_LORA_MOSI = 11;
constexpr int8_t PINO_LORA_CS = 10;
constexpr int8_t PINO_LORA_RESET = 9;
constexpr int8_t PINO_LORA_DIO1 = 14;
constexpr int8_t PINO_LORA_BUSY = 8;

constexpr int8_t PINO_LED_RGB = 48;  // LED da própria placa

// Cartão microSD (OPCIONAL, SPI próprio): os mesmos pinos do Sabiá e do Bem-te-vi.
// O registro do Ninho (dados de todos os módulos) usa o cartão se houver; sem
// cartão, a memória da placa. O longo prazo fica no Drive. Entra no firmware
// junto com a comunicação com os módulos.
constexpr uint8_t PINO_SD_CS = 38;
constexpr uint8_t PINO_SD_SCK = 39;
constexpr uint8_t PINO_SD_MISO = 40;
constexpr uint8_t PINO_SD_MOSI = 41;
