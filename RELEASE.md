# Publicação e sincronização de grupos

- Toda publicação de código deve alterar a versão em `version.json` e na meta `ignis-build` do index, na mesma revisão, e usar query de versão nova para os arquivos JS/CSS alterados. O versionador verifica a versão publicada a cada minuto, ao voltar à aba e antes dos e-mails. Não limpa localStorage/IndexedDB.
- Grupos ARLA/Relatório são confirmados no documento dados_v4 pelo servidor, nunca pelo cache. Sem conexão ou com sincronização pendente o preparo do e-mail é bloqueado. Grupos cadastrados usam os destinatários e corpo oficiais; blocos sem cadastro exigem digitação e confirmação manual. Rascunhos já abertos no Outlook não são controlados pelo IGNIS.
- O listener atualiza só os grupos quando não houver alterações locais pendentes. O save rejeita sobrescrita concorrente dos grupos. A versão inicial anterior a esta proteção exige uma atualização manual da página em cada máquina.
- Validação: node scripts/test-release-guard.js. Testar também duas sessões reais, sem enviar mensagens reais.
