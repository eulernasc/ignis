# Primeiro benchmark Kumo CPU — 10/12/2026
Fonte: https://github.com/eulernasc/ignis/actions/runs/48580356572
Execução concluída com sucesso; resultado original preservado em kumo-first-run.json.
12 exemplos sintéticos, 6 positivos e 6 negativos. Kumo no limiar 0,5: TP=2, FP=0, FN=4, TN=6; precisão=100%, recall=33,3%, acurácia=66,7%. Tendência: TP=6, FP=0, FN=0, TN=6. Persistência: TP=5, FP=0, FN=1, TN=6.
AUC ROC descritiva do Kumo: 94.44%; indica capacidade de ordenação neste conjunto, não desempenho validado em produção. Brier: 0.1677. Tempo medido do carregamento do modelo e inferência: 2.532 s, excluindo instalação de dependências.
Decisão: manter tendência como referência no LAB; Kumo ainda não aprovado como motor principal (recall inferior à meta proposta de 70%). Não ajustar o limiar usando os mesmos 12 casos e reivindicar validação. A fixture simples favorece tendências lineares. Próximo teste: ampliar cenários sintéticos (mudanças abruptas, sazonalidade, ruído, recuperação, falta de dados e atrasos), separar temporalmente contexto, calibração e teste intocado; depois avaliar amostra real autorizada e protegida. Não publicar dados reais nem modificar Firebase.
