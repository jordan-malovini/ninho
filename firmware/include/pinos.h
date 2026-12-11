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
