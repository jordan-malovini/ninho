// NINHO - pinos (ESP32-S3), ver docs/hardware.md. Ainda não testado na placa.
#pragma once

#include <stdint.h>

// Módulo LoRa 915 MHz (SX1262) no SPI: os MESMOS pinos do Bem-te-vi (mesma placa, mesma fiação).
// Padrão do firmware; dá para trocar em Ajustes > Rádio LoRa. Antes o BUSY ficava no GPIO 8, que não
// lê na placa da Rev A, e o RESET no 9, que é o SCL do I2C nos outros módulos.
constexpr int8_t PINO_LORA_SCK = 12;
constexpr int8_t PINO_LORA_MISO = 15;
constexpr int8_t PINO_LORA_MOSI = 11;
constexpr int8_t PINO_LORA_CS = 10;
constexpr int8_t PINO_LORA_RESET = 16;
constexpr int8_t PINO_LORA_DIO1 = 17;
constexpr int8_t PINO_LORA_BUSY = 18;

// I2C (OPCIONAL): RTC DS3231, para o Ninho saber a hora sem internet e passar aos módulos.
// Os mesmos pinos do Sabiá e do Bem-te-vi. Reservados; o firmware ainda não lê o RTC.
constexpr uint8_t PINO_SDA = 21;
constexpr uint8_t PINO_SCL = 9;

constexpr int8_t PINO_LED_RGB = 48;  // LED da própria placa

// Cartão microSD (OPCIONAL, SPI próprio): os mesmos pinos do Sabiá e do Bem-te-vi.
// O registro do Ninho (dados de todos os módulos) usa o cartão se houver; sem
// cartão, a memória da placa. O longo prazo fica no Drive. Entra no firmware
// junto com a comunicação com os módulos.
constexpr uint8_t PINO_SD_CS = 38;
constexpr uint8_t PINO_SD_SCK = 39;
constexpr uint8_t PINO_SD_MISO = 40;
constexpr uint8_t PINO_SD_MOSI = 41;
