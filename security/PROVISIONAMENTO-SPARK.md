# Criação de usuários pelo IGNIS (candidato)

O ADM Master pode cadastrar novos usuários com e-mail e senha por uma instância auxiliar do Firebase Auth com persistência em memória. O Firestore continua usando a sessão original. Perfis antigos mantêm a validação do UID legado. Perfis novos usam o e-mail autenticado como login. Não exige Functions ou Blaze.

Não publicar o frontend em produção antes de comparar as regras reais com spark-final.rules, fazer backup, compilar e testar as regras candidatas e publicar a alteração restrita à criação de perfis. Validar criação por ADM Master, rejeição por admin/usuário/anônimo, rejeição de role adm, login em outra sessão e preservação das contas antigas. Não executar scripts de migração de contas existentes. Em caso de erro de cadastro, verificar o Auth e Firestore antes de repetir.
