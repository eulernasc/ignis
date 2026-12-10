# IGNIS LAB | Fase 02
Ambiente independente, sem credenciais, sem dados reais e sem integração com produção.
O laboratório mostra somente indicadores históricos fictícios; ainda não executa Kumo, Nemotron nem previsões.
## Abrir sem instalar nada
Baixe IGNIS-LAB.html e abra o arquivo local no navegador. A versão autônoma contém somente os mesmos dados sintéticos e não faz chamadas de rede. Não confundir com o IGNIS operacional.
## Executar
Requer Node.js 22 para testes; Python 3 opcional para servidor estático.
A partir da raiz do repositório, execute:
```sh
node --test predictive/tests/lab.test.mjs
python -m http.server 8090 --bind 127.0.0.1 --directory predictive
```
Abra http://127.0.0.1:8090/lab.html. Não publique via GitHub Pages nesta fase.
## Emulador Firestore (opcional)
Requer Firebase CLI e Java compatível instalados localmente. Projeto exclusivamente demo, sem login ou chave de serviço. Execute a partir de predictive:
```sh
firebase emulators:exec --only firestore --project demo-ignis-predictive-lab "node tests/emulator-smoke.mjs"
```
Caso a CLI não injete GCLOUD_PROJECT, defina explicitamente GCLOUD_PROJECT=demo-ignis-predictive-lab antes do comando. O smoke test exige FIRESTORE_EMULATOR_HOST=127.0.0.1:8088 e recusa credenciais de serviço. As regras negam todas as operações dos clientes; não há qualquer deploy.
## Limites da fase
- 6 equipamentos fictícios, 42 dias, 252 registros gerados deterministicamente.
- Metas de acompanhamento: pesada 90%, leve 93%, máquinas 95%; empilhadeiras fora.
- Cálculo histórico por somas de atividade e litros, meta ponderada por litros, como em planejamento2027.js.
- Interface sem rede (CSP connect-src none), sem SDK Firebase, sem API de IA.
- Nenhum histórico real, token, senha, exportação, identificador corporativo ou resultado real no GitHub público.
- Futuras extrações devem ser explicitamente autorizadas, somente leitura, armazenadas fora do repositório e versionadas por data de corte.
- Nenhuma alteração na main, nenhum deploy e nenhuma ativação de cobrança. Não mesclar esta branch na produção.
## Próxima fase
Definir contrato de dados, validação de manifesto e patches, qualidade, disponibilidade temporal, anonimização, autorização e amostra local. Só então comparar modelos; nenhuma precisão é alegada nesta fase.
