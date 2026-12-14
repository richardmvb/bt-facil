# Especificação: Super Misto 12 e Super Misto 16 (2 ou 3 quadras)

**Projeto:** bt-facil (richardmvb/bt-facil)
**Status:** proposta para implementação
**Origem:** simulações feitas a partir da leitura do código atual (`schedule.service.ts`, `schedule-shuffle.ts`, `setup-rules.ts`) e de scripts que replicam as regras de geração.

---

## 1. Contexto e objetivo

Hoje o app suporta o formato misto no Super 24 (12 rodadas em 6 quadras, ou 24 rodadas em 3 quadras) e o Super 12 (11 rodadas em 3 quadras, 8 jogos por atleta). Não existe um formato misto compacto para grupos menores.

Objetivo: adicionar dois formatos mistos (metade homens, metade mulheres), cada um configurável para 2 ou 3 quadras:

| Formato                     | Atletas               | Jogos por atleta | Parceiros por atleta                               |
| --------------------------- | --------------------- | ---------------- | -------------------------------------------------- |
| **Super 12 misto compacto** | 6 homens + 6 mulheres | 6                | 6 (todas as pessoas do outro gênero, uma vez cada) |
| **Super 16 misto**          | 8 homens + 8 mulheres | 8                | 8 (todas as pessoas do outro gênero, uma vez cada) |

Em ambos, cada atleta joga com cada pessoa do outro gênero exatamente uma vez. A fase final é direta: os 4 melhores homens e as 4 melhores mulheres formam 4 duplas, que jogam **final** e **3º lugar** ao mesmo tempo.

### Fora de escopo

- Outros tamanhos (10, 14, 20 etc.).
- Mudar o Super 12 atual (11 rodadas), o Super 24 ou os formatos em grupos.
- Chaves de eliminatória além de final e 3º lugar.

---

## 2. Conceitos e vocabulário

- **Rodada (de tempo):** um bloco de tempo em que todas as quadras jogam ao mesmo tempo (um "horário"). É o conceito usado na interface.
- **Ciclo de parceiros:** conjunto de jogos em que cada atleta joga uma vez com um parceiro novo. No Super 12 são 3 jogos por ciclo; no Super 16 são 4 jogos por ciclo. **Não usar "R1..R8" para ciclo** na interface, para não confundir com a rodada.
- **Marco de equidade:** momento em que todos os atletas jogaram o mesmo número de jogos. O ranking só é totalmente justo nesses marcos, e o corte antecipado para a final só deve ser permitido neles.

---

## 3. Regras do formato

### 3.1 Parcerias (reuso)

Reusar a rotação cíclica já existente em `createMixedPartnerRounds` (`schedule.service.ts`): o homem `i` joga com a mulher `(i + c) mod n` no ciclo `c`, com `n = 6` ou `n = 8`. Isso garante parceiros únicos e 1 jogo por atleta por ciclo.

### 3.2 Adversários

Em cada ciclo, as `n` duplas são divididas em `n/2` jogos (3 jogos no Super 12, 4 no Super 16). A divisão deve **maximizar a diversidade de adversários** e **minimizar repetições**, como o gerador atual já faz com busca heurística (`generateBalanced` / otimizador de `schedule-shuffle.ts`).

### 3.3 Agenda por formato e quadras

| Formato  | Quadras | Jogos | Rodadas classificatórias | Marcos de equidade   | Estrutura                                                                                                       |
| -------- | ------- | ----- | ------------------------ | -------------------- | --------------------------------------------------------------------------------------------------------------- |
| Super 12 | 3       | 18    | 6                        | toda rodada          | 1 ciclo (3 jogos) = 1 rodada; todos jogam em todas as rodadas                                                   |
| Super 12 | 2       | 18    | 9                        | rodadas 3, 6 e 9     | blocos de 2 ciclos = 6 jogos = 3 rodadas de 2 jogos                                                             |
| Super 16 | 3       | 32    | 11                       | rodadas 4, 8 e 11    | blocos de 3 ciclos (12 jogos = 4 rodadas de 3), 3 ciclos, 3 ciclos e 2 ciclos (8 jogos = 3 rodadas de 3, 3 e 2) |
| Super 16 | 2       | 32    | 16                       | rodadas 2, 4, ... 16 | 1 ciclo (4 jogos) = 2 rodadas de 2 jogos                                                                        |

Notas:

- **Super 12 em 3 quadras:** como 3 jogos × 4 atletas = 12, ninguém descansa na fase classificatória.
- **Super 12 em 2 quadras:** cada atleta joga 6 das 9 rodadas. A viabilidade da distribuição por blocos de 2 ciclos **ainda não foi simulada** e deve ser validada na implementação (ver seção 8).
- **Super 16 em 3 quadras:** os 4 jogos de um ciclo não cabem em 3 quadras, então os jogos são empacotados em blocos de ciclos. Jogar "3 + 1" por ciclo gastaria 16 rodadas em vez de 11.
- **Super 16 em 2 quadras:** cada ciclo ocupa 2 rodadas; basta decidir quais 2 jogos vão primeiro para reduzir jogos seguidos entre ciclos.
- A **última rodada** do Super 16 em 3 quadras tem só 2 jogos (uma quadra livre). É esperado.

### 3.4 Fase final

- Tempo extra: **1 rodada** (final e 3º lugar simultâneos, em 2 quadras). Em apenas 1 quadra, soma mais 1 rodada.
- Classificados: 4 melhores de cada gênero formam 4 duplas. Seguir a regra de formação de duplas já usada no Super 24 (`finals.service.ts` / `setup-rules.ts`, "How the 12 qualifiers become pairs").
- No Super 12 compacto, 4 de 6 por gênero avançam, então o corte é fraco. Opção configurável: **final direta com os 2 melhores de cada gênero** (sem 3º lugar), com o mesmo tempo (1 rodada).

---

## 4. Alterações propostas por arquivo

> Nomes de arquivos e funções observados no repositório. Linhas e assinaturas devem ser reconfirmadas na implementação.

### 4.1 `src/app/domain/tournament-setup/setup-rules.ts`

- `availableSizes`: no modo misto sem grupos, permitir 16 (hoje: `[8, 10, 12, 24]`). Criar uma variante identificada para o Super 12 compacto (por exemplo, `variant: 'compact'`) ou um novo identificador de formato, sem alterar o Super 12 atual.
- `availableCourts`: Super 12 compacto → `[3, 2]`; Super 16 misto → `[3, 2]`.
- `requiredRounds` / `expectedRounds`: retornar o número de rodadas da tabela 3.3 (6/9 e 11/16).
- Regras de composição: exigir número igual de homens e mulheres (6+6 e 8+8) e bloquear a geração caso contrário, com mensagem clara.

### 4.2 `src/app/core/schedule.service.ts`

- Reusar `createMixedPartnerRounds(players, n)` com `roundCount = n` (6 ou 8).
- **Super 12 compacto / 3 quadras:** gerar os ciclos, dividir as 6 duplas de cada ciclo em 3 jogos (um jogo por quadra) com otimização de adversários. Cada ciclo vira uma rodada.
- **Super 16 / 3 quadras:** nova rotina `toBlockRounds(cycles, courts, blocks)` (nome sugerido), análoga a `toSuper24Rounds`:
  1. Dividir os 8 ciclos em blocos de 3, 3 e 2.
  2. Para cada bloco, escolher os pareamentos de adversários e **distribuir os jogos em rodadas** com capacidade `[3,3,3,3]`, `[3,3,3,3]` e `[3,3,2]`, com a restrição de que nenhum atleta apareça duas vezes na mesma rodada (backtracking).
  3. Repetir com reinícios aleatórios (a simulação rodou da ordem de 10 mil construções em cerca de 2 minutos) e escolher a melhor pela função de custo abaixo.
- **Super 16 / 2 quadras e Super 12 / 2 quadras:** dividir cada ciclo (ou bloco de 2 ciclos, no Super 12) em rodadas de 2 jogos, escolhendo quais jogos vão primeiro para minimizar jogos seguidos.

### 4.3 `src/app/core/schedule-shuffle.ts`

- `blockSize` hoje é `size === 24 && courts === 3 ? 2 : 1` (`schedule.service.ts:73`). Generalizar para receber o tamanho do bloco por formato (3 ciclos no Super 16/3 quadras, 2 ciclos no Super 12/2 quadras, 1 nos demais).
- Garantir que a embaralhação respeite os blocos, para preservar os marcos de equidade.

### 4.4 Validação (`validateSchedule` e correlatos)

Invariantes que devem ser verificadas após gerar, a cada sorteio:

1. Cada atleta joga exatamente 6 (Super 12) ou 8 (Super 16) jogos.
2. Cada atleta joga com cada pessoa do outro gênero exatamente uma vez.
3. Toda dupla tem 1 homem e 1 mulher.
4. Ninguém aparece em dois jogos da mesma rodada.
5. Número de jogos por rodada respeita a capacidade de quadras.
6. Nos marcos de equidade, todos têm o mesmo número de jogos.

### 4.5 Corte antecipado e finais

- Permitir iniciar a final apenas nos marcos de equidade (tabela 3.3).
- Reusar `finals.service.ts` com 4+4 classificados; adicionar a opção de final direta 2+2 (seção 3.4).

### 4.6 Tela "Seu caminho" (`path-card.service.ts`, `scenario-engine.ts`)

- O cálculo exato hoje tem limite de aproximadamente 18 jogos restantes. O Super 12 compacto tem 18 jogos (no limite, validar se usa o cálculo exato). O Super 16 tem 32 jogos e deve usar **simulação** (Monte Carlo), com a mesma interface de resultado.

### 4.7 Interface e i18n

- Seleção de formato e quadras no assistente de criação, com resumo "X rodadas, ~Y h" (usar a seção 7).
- Textos em pt-BR e inglês; explicar o conceito de "rodada" e o marco de equidade.
- Campo opcional "duração média do jogo" e "intervalo entre rodadas" para a estimativa de horário.

---

## 5. Função de custo da otimização (sugestão)

Minimizar, nessa ordem de prioridade:

1. Maior sequência de rodadas seguidas jogando por atleta (Super 16/3 quadras: meta ≤ 4).
2. Pares de adversários não cobertos (maximizar cobertura).
3. Repetição máxima do mesmo adversário (meta ≤ 2 ou 3).
4. Número de jogos "costas com costas" (atleta que termina uma rodada e já joga a seguinte).

Os pesos usados nas simulações foram da ordem de: cobertura × 6, repetição × 8, sequência × 25, costas com costas × 1. Ajustar com testes.

---

## 6. Resultados das simulações (referência para testes)

Uma amostra por formato, com busca heurística. Os valores variam a cada sorteio.

| Formato              | Pares de adversários cobertos           | Repetição máx. do mesmo adversário | Maior sequência jogando             | Observação                                   |
| -------------------- | --------------------------------------- | ---------------------------------- | ----------------------------------- | -------------------------------------------- |
| Super 16 / 2 quadras | 110 de 120 (até 116 em outras amostras) | 2                                  | 2 rodadas                           | maior espera: 40 min                         |
| Super 16 / 3 quadras | 79 a 91 de 120                          | 3 a 5                              | 4 rodadas                           | 78 casos de jogos seguidos na melhor amostra |
| Super 12 / 3 quadras | 54 a 58 de 66                           | 2 a 4, conforme o objetivo         | todas as rodadas (ninguém descansa) | cada atleta enfrenta de 8 a 11 dos outros 11 |
| Super 12 / 2 quadras | não simulado                            | não simulado                       | não simulado                        | validar na implementação                     |

Critérios de aceite sugeridos: o gerador deve atingir pelo menos o nível de cobertura e repetição acima em 95% dos sorteios, dentro de um tempo máximo (por exemplo, 3 segundos no dispositivo).

---

## 7. Estimativa de tempo (jogos de 1 set até 6 games)

Total de rodadas = classificatórias + 1 (final e 3º lugar simultâneos).

| Formato              | Rodadas | Jogo de 20 min | Jogo de 25 min | Jogo de 30 min | Com 5 min de intervalo por rodada |
| -------------------- | ------- | -------------- | -------------- | -------------- | --------------------------------- |
| Super 12 / 3 quadras | 7       | 2h20           | 2h55           | 3h30           | + 35 min                          |
| Super 12 / 2 quadras | 10      | 3h20           | 4h10           | 5h00           | + 50 min                          |
| Super 16 / 3 quadras | 12      | 4h00           | 5h00           | 6h00           | + 1h00                            |
| Super 16 / 2 quadras | 17      | 5h40           | 7h05           | 8h30           | + 1h25                            |

Premissas: todas as quadras começam e terminam juntas; a duração do jogo é uma estimativa (um set até 6 games costuma levar 20 a 30 min) e deve ser medida em campo.

---

## 8. Testes

**Unitários**

- Invariantes da seção 4.4 para os 4 formatos.
- Pareamento de parceiros: cada atleta com cada pessoa do outro gênero exatamente uma vez.
- Capacidade por rodada: `[3,3,3,3]`, `[3,3,3,3]`, `[3,3,2]` no Super 16/3 quadras.

**Propriedade (property-based), seguindo `finals-bracket.property.spec.ts`**

- Para várias sementes, o gerador sempre devolve agenda válida e marcos de equidade corretos.

**e2e (pasta `e2e/`)**

- Criar torneio de cada formato, jogar até o fim e conferir final e 3º lugar.
- Corte antecipado só nos marcos de equidade.

**A validar na implementação**

- Existência de agenda válida para Super 12 em 2 quadras (blocos de 2 ciclos).
- Desempenho do gerador (tempo) no dispositivo móvel.

---

## 9. Riscos e trade-offs

| Tema                       | Super 12 / 3 quadras      | Super 16 / 3 quadras               | Super 16 / 2 quadras      |
| -------------------------- | ------------------------- | ---------------------------------- | ------------------------- |
| Duração                    | mais curto                | médio                              | mais longo                |
| Descanso                   | nenhum (6 jogos seguidos) | pouco, sequências de até 4 rodadas | bom (joga 1 e descansa 1) |
| Diversidade de adversários | boa                       | mais fraca que com 2 quadras       | melhor                    |
| Complexidade de gerar      | baixa                     | alta (blocos + backtracking)       | média                     |

Pontos de atenção:

- No Super 12 em 3 quadras são até 3 horas de jogos seguidos; prever uma pausa opcional entre a rodada 3 e a 4.
- Cortar 4 de 6 por gênero é um corte fraco; oferecer a final direta 2+2.
- Empates de classificação são prováveis; reusar os critérios atuais (vitórias, saldo de games, games pró, confronto direto ou sorteio).
- Atrasos acumulam por rodada, porque a rodada só começa quando todas as quadras terminam. Sugerir folga de 5 min por rodada na estimativa.

---

## 10. Questões em aberto

1. Nome do formato novo de 12 atletas para não conflitar com o Super 12 atual (por exemplo, "Super 12 misto compacto").
2. Formato de pontuação: confirmar suporte a set único até 6 games e à regra de ponto decisivo no 40–40.
3. Regra de formação das 4 duplas finais com 4+4 classificados (ranking 1º com 1ª, 2º com 2ª etc.).
4. Permitir a final direta 2+2 como opção?
5. Super 12 em 2 quadras entra no escopo da primeira versão?
6. O limite de simulação do "Seu caminho" deve mudar para acomodar 32 jogos?

---

## 11. Estimativa de esforço (indicativa, não validada)

| Item                                                       | Esforço                                                             |
| ---------------------------------------------------------- | ------------------------------------------------------------------- |
| Super 12 compacto / 3 quadras                              | 1 a 1,5 dia                                                         |
| Super 16 / 2 quadras                                       | 1 a 1,5 dia                                                         |
| Super 16 / 3 quadras (blocos + backtracking + custo)       | 2 a 3 dias                                                          |
| Super 12 compacto / 2 quadras (inclui validar viabilidade) | 1 a 2 dias                                                          |
| Interface, i18n, "Seu caminho", testes e e2e               | 2 a 3 dias                                                          |
| **Total**                                                  | **cerca de 7 a 11 dias, ou menos com reaproveitamento do Super 24** |

Ordem sugerida de entrega: (1) Super 12 compacto / 3 quadras, (2) Super 16 / 2 quadras, (3) Super 16 / 3 quadras, (4) Super 12 compacto / 2 quadras.
