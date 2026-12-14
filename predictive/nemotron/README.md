# IGNIS | Laboratório Nemotron (fase experimental)
Modelo candidato: NVIDIA-Nemotron-3-Nano-4B-GGUF Q4_K_M (2,84 GB), licença NVIDIA Nemotron Open Model License. Conferir licença e autorização corporativa antes de baixar. Fonte oficial: https://huggingface.co/nvidia/NVIDIA-Nemotron-3-Nano-4B-GGUF
Runtime: https://github.com/ggml-org/llama.cpp/releases (Windows CPU, versão compatível com o modelo). Idioma oficial inglês; saída em português por catálogo controlado.

## Teste exclusivamente fictício
1. TI deve autorizar a instalação e conferir RAM disponível, arquitetura CPU e integridade do runtime e pesos. Baixar apenas código/pesos públicos; não instalar na pasta Kumo.
2. Com o ambiente já preparado e isolado de rede externa, iniciar o servidor local (ajustar caminho ao arquivo GGUF instalado):
   `llama-server.exe -m NVIDIA-Nemotron3-Nano-4B-Q4_K_M.gguf --host 127.0.0.1 --port 8091 --alias nemotron-4b-lab -ngl 0 -c 2048 --reasoning-budget 0`
3. Em outro terminal, nesta pasta, executar `py -3.11 lab.py --synthetic` e confirmar somente em ambiente aprovado. Nenhum arquivo real é aceito. Não usar opções de download ou endpoints externos com dados reais.
4. Testes de contrato: `py -3.11 -m unittest -v test_lab.py`. São testes de código, não prova de qualidade do modelo.
5. Critérios de piloto: 3/3 casos fictícios válidos, nenhum diagnóstico sem evidência, registrar tempo por caso. Repetir com conjunto ampliado, comparar com baseline de regras e medir recursos/latência antes de integrar ao IGNIS. O catálogo e guardas são determinísticos; a utilidade de ordenar ações pelo LLM ainda precisa ser demonstrada.

## Próximas fases (não implementadas)
- Histórico local por lote com data, semana-alvo, contagem, versão, métricas agregadas e referências de arquivos mantidas pelo usuário. Nunca guardar chave de conciliação, previsão individual ou identificadores no Firebase/browser storage nesta fase.
- Leitura de métricas agregadas validadas e autorizadas, contrato de entrada estrito. Não alterar limiares, arquivos ou conciliação da previsão de 14/12 (21–27/12).
- Interface ADM Master com evidências, ações sugeridas e revisão humana; sem alertas operacionais até homologação.
- Medir se Nemotron melhora a priorização em comparação a regras simples. Se não melhorar, manter regras.
- Avaliar segurança de execução, licença e política de dados da empresa antes de qualquer uso real.
