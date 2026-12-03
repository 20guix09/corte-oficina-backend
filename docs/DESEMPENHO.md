# Abertura e navegação da Pontual

A tela inicial consulta `GET /api/workspace`. O endpoint autentica a sessão e reúne projetos, chapas, sobras e regras. No PostgreSQL, lê os registros em lote, dentro de uma transação com o contexto da empresa para a RLS. Não armazena dados de uma empresa em cache global e não expõe credenciais ao navegador.

`GET /api/workspace?projeto=<id>` reúne o projeto, suas peças, planos e estoque. Um projeto de outra empresa continua retornando 404. A preparação de chapas ocorre apenas se houver cadastro ou orientação pendente; importação, otimização e validação mantêm suas verificações.

## Verificação

`npm test` compara a abertura antiga com a consolidada em PostgreSQL embarcado, usando as mesmas contas e dados. Resultado: 5 para 1 chamadas HTTP e 21 para 5 consultas SQL. São contagens de trabalho, não uma promessa de redução equivalente no tempo de resposta em produção.

O navegador não reconstrói novamente todos os relatórios recebidos do servidor ao abrir um projeto. A seleção de peças continua reaproveitando o desenho e os relatórios; tabelas têm paginação e a impressão completa é preparada somente quando solicitada.

A entrada usa fontes do sistema e não baixa a fotografia de ambientação. O carregamento revela a marca original com SVG/CSS, respeita movimento reduzido e não impõe duração mínima.

## Publicação

Publicar o servidor antes do frontend. O cliente reconhece exclusivamente a resposta 404 `Rota não encontrada.` para trabalhar temporariamente com as rotas anteriores durante a atualização. Falhas de sessão, permissão ou registro inexistente não acionam essa compatibilidade. Nenhuma gravação é repetida automaticamente.

O serviço atual do Render usa uma instância gratuita e um repositório por URL pública. A instância pode suspender por inatividade e exigir tempo de inicialização; essa espera não é eliminada com ajustes de CSS. A conexão de banco continua privada no backend e com TLS verificado. Não foi alterado o plano de hospedagem.
