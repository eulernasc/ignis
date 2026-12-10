# Kumo em ambiente privado autorizado
Não usar GitHub Actions, ChatGPT, API externa ou armazenamento público para o pacote real. O pacote gerado pelo ADM Master é opcional, exige autorização corporativa explícita no momento de gerar e contém atributos derivados ainda confidenciais. Não contém placas, nomes, operação, combustível, valores brutos de km/litros, nem datas absolutas; não representa anonimização garantida.
Em uma estação corporativa aprovada com Python 3.11, instale as dependências ANTES de gerar/copiar o pacote:
```
python -m pip install --index-url https://download.pytorch.org/whl/cpu torch==2.7.1
python -m pip install structured-data-models==0.2.1 pandas scikit-learn==1.7.2
python kumo-private.py --prepare
```
A preparação só usa dados fictícios e baixa pesos públicos. Depois, desconecte a rede (ou use ambiente isolado autorizado). Gere o pacote no IGNIS e mantenha-o nesse dispositivo. Execute:
```
python kumo-private.py --input ignis-kumo-privado.json --out ignis-kumo-metricas.json
```
O processo em análise bloqueia funções Python de conexão e utiliza cache offline; isolamento de rede do dispositivo continua necessário. Não gera relatórios por placa nem resultados individuais. Apenas métricas agregadas na saída. Contexto Kumo limitado a 512 exemplos por escolha de desempenho, regressão usa treino completo, limiares definidos no ajuste. Kumo, regressão e híbrido comparados na mesma amostra. Janela já observada e reimportações limitam interpretação: não é homologação. Não altere Firebase. Não envie o pacote de entrada para o ChatGPT; compartilhe apenas métricas agregadas se autorizado. As regras de uso/licença e segurança corporativas devem ser verificadas antes da execução real.
