// NINHO - falar com os módulos com a senha de cada um.
//
// O Ninho pede a senha de cada módulo uma vez e guarda na placa. Com ela entra
// no módulo do jeito dele:
//  - Sabiá e Sabiá Lite: POST /api/sessao -> cookie "sabia=..." (docs/api.md do Sabiá);
//  - João-de-Barro e módulos da base comum: POST /api/entrar -> token no cabeçalho X-Token.
// A página do Ninho fala com qualquer módulo por POST /api/modulo, e o Ninho
// repassa com a senha certa (o navegador não precisa saber o endereço nem a senha).
//
//   POST /api/modulo        (token) {i, metodo, caminho, corpo} -> a resposta do módulo
//   POST /api/modulo/senha  (token) {i, senha}  confere no módulo e guarda
//   POST /api/modulo/sair   (token) {i}         esquece a senha
//   POST /api/modulos/hora  (token)             passa a hora do Ninho para todos agora
//
// Clima para o Sabiá Lite: a cada 5 min, se há estação (Bem-te-vi pelo Wi-Fi ou
// pelo rádio, com notícia de no máximo 15 min), o Ninho manda o clima a cada
// Sabiá Lite com senha guardada: POST /api/comando {"acao":"climaNinho", ...}.
// Sem estação, não manda nada, e o Sabiá Lite esconde o clima da página.
#pragma once

#include <Arduino.h>
#include <WebServer.h>
#include <math.h>

namespace ninho {

struct Resposta {
  int codigo = 0;  // código HTTP do módulo; negativo = não conectou
  String corpo;
  String tipo;     // Content-Type
};

void acessoIniciar();
void acessoRotas(WebServer& s);
bool acessoTemSenha(size_t i);
void acessoEsquecer(size_t i);
// Pede ao módulo, entrando com a senha guardada se precisar (e de novo se a sessão caiu).
// automatico = o Ninho pedindo sozinho: vai com o cabeçalho X-Ninho, que não segura o Wi-Fi do sensor.
Resposta acessoPedir(size_t i, const char* metodo, const char* caminho, const String& corpo = String(), bool automatico = true);
// Entra de novo com a senha guardada (a sessão pode ter vencido sem o módulo dizer 401: ler é livre).
bool acessoEntrarDeNovo(size_t i);
// A senha da página do módulo mudou pelo Ninho: passa a guardar a nova (se já guardava uma).
void acessoSenhaTrocada(size_t i, const String& senha);
// Cabeçalho para falar com o módulo com a senha guardada (entra se precisar):
// nome = "Cookie" ou "X-Token". false se não tem senha ou não conseguiu entrar.
bool acessoCabecalho(size_t i, String& nome, String& valor);
// Confere a hora do módulo e acerta se estiver diferente da do Ninho.
void acessoAcertarHora(size_t i);
extern volatile bool acessoPedirHora;

struct ClimaRepasse {  // NAN = sem leitura
  float temperatura = NAN, umidade = NAN, pressao = NAN, chuvaHojeMm = NAN, ventoMs = NAN, rajadaMs = NAN;
};
void acessoClimaDoRadio(const ClimaRepasse& c, uint32_t idadeS);  // a última estação do rádio e há quanto mediu (loop)
void acessoSoloDoRadio(const String& lista);  // os João-de-Barro do rádio, em JSON (loop principal)
void acessoRepassarClima();
uint32_t acessoLeituraPedida(const char* nome);  // quando o João-de-Barro `nome` deve medir (0 = sem pedido), para o rádio                       // manda o clima aos Sabiá Lite (tarefa dos módulos)

}  // namespace ninho
