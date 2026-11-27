# Publicar Corte Oficina — Pontual 1.6.1

Para esta instalação exclusiva, siga também [INSTALACAO-PONTUAL.md](INSTALACAO-PONTUAL.md). O ID fixo da empresa é obrigatório e o cadastro público permanece bloqueado.

## Arquitetura

As telas são servidas pelo Cloudflare Pages. Requisições em `/api` passam por uma Pages Function e chegam ao servidor Node.js, que executa a otimização e os PDFs e acessa PostgreSQL no Supabase. O navegador usa um único endereço e continua com cookies HttpOnly, Secure e SameSite Strict.

O login continua pertencendo ao Corte Oficina. A migração preserva os hashes das senhas existentes. Supabase Auth e acesso direto do navegador às tabelas não fazem parte desta versão.

## Estado preparado nesta entrega

- Projeto **Corte Oficina** criado na organização escolhida, na região São Paulo.
- Sete tabelas em schema privado `corte_oficina`, com RLS habilitada e acesso de `anon` e `authenticated` revogado.
- Credencial de execução definida como `corte_backend`, com permissões de dados e sem poderes administrativos. A ativação do login dessa credencial depende da configuração privada descrita abaixo.
- Código de publicação, migração e testes incluídos. A publicação final do servidor e do Pages depende das contas de hospedagem e das variáveis privadas.

A mudança do código não copia o banco do seu Codespace. O banco da nuvem começa sem as empresas locais até a transferência explícita ou a criação de uma conta de teste.

## Banco Supabase

No projeto novo, as migrations desta entrega já foram aplicadas. Para outra instalação, aplique os arquivos SQL de `supabase/migrations` na ordem. O servidor não tenta criar tabelas nem executar migrations com a credencial de runtime.

Use a conexão **Session pooler** indicada em **Connect** se o servidor só alcançar IPv4. Copie a origem e o usuário exatos do painel. O host do pooler depende do projeto e não deve ser presumido. Use conexão direta quando houver IPv6 acessível. Conexões remotas exigem TLS com validação do certificado. Configure `PGSSLROOTCERT` com o certificado CA do projeto quando necessário.

Para criar a credencial privada do servidor, configure `MIGRATION_DATABASE_URL` com a conexão administrativa e `APP_ORIGIN` com a origem HTTPS definitiva do Pages, em um arquivo local privado como `.env.setup.local`. Execute uma única vez.

```bash
node --env-file=.env.setup.local scripts/configure-postgres.mjs
```

O script gera uma senha aleatória, configura o login do papel `corte_backend` e valida sua conexão. Salva `.env.production.local` com permissão restrita e recusa substituir um arquivo existente. A senha administrativa não é incluída nesse arquivo. O papel privado é compartilhado com o servidor, sem chave administrativa no frontend. Execute isso antes de publicar. Repetir a configuração troca a senha desse papel, portanto pare o servidor e prepare a atualização das variáveis se precisar refazê-la.

## Transferir o banco local

1. Pare o servidor local e faça uma cópia privada da pasta `data` completa.
2. Confira a conexão de destino e mantenha o aplicativo da nuvem parado durante a transferência.
3. Na pasta do sistema, execute com a configuração privada já validada.

```bash
node --env-file=.env.production.local scripts/migrate-sqlite.mjs data/corte.sqlite --confirm-empty-target
```

O script abre o SQLite somente para leitura, verifica integridade e importa empresas, usuários, aceite/telefone, vínculos Google e registros de projetos, peças, chapas, sobras e planos. Preserva IDs, versões, datas e dados originais. Recusa um destino que já contenha empresas. Uma falha desfaz a transferência.

Sessões e links antigos de recuperação não são copiados. Entre novamente depois da transferência. O SQLite original continua sendo sua cópia de retorno. Não use os dois sistemas simultaneamente para confirmar produção ou reservar a mesma sobra física.

## Servidor Node.js

O `Dockerfile` usa Node.js 24 e instala somente dependências de produção. `render.yaml` propõe um serviço Render no plano `free`, sem criar outro banco. Confira o plano exibido pela conta antes de concluir a criação. O plano gratuito pode ter espera ao iniciar e recursos limitados para cálculos maiores. Qualquer mudança para plano pago exige escolha explícita.

No servidor, configure os valores de `.env.production.local` como variáveis privadas. `DATABASE_URL`, `APP_ORIGIN`, `PROXY_TOKEN`, `INSTALLATION_COMPANY_ID` e `COOKIE_SECURE=true` são obrigatórios no modo de produção. `TRUST_PROXY=1` pressupõe um proxy confiável imediatamente antes do Express. O health check é `/ready`, que verifica também a conexão com o banco. `/health` informa versão e tipo de armazenamento.

Somente o proxy do Pages deve chamar a API publicada. O servidor exige o segredo em `X-Corte-Proxy-Token`. A origem pública precisa coincidir com `APP_ORIGIN`. A URL do servidor, sozinha, não substitui a URL do sistema.

## Cloudflare Pages

Conecte o repositório e a branch que contém esta versão, com estas configurações.

| Configuração | Valor |
| --- | --- |
| Framework | None |
| Build command | `npm run build:pages` |
| Build output directory | `dist` |
| Root directory | Raiz do repositório |
| Node.js do build | 24 |
| `BACKEND_ORIGIN` | Origem HTTPS do servidor Node, sem caminho |
| `PROXY_TOKEN` | O mesmo segredo privado configurado no servidor |

Configure as variáveis da Pages Function no painel de produção. `PROXY_TOKEN` deve ser segredo e nunca pode ser escrito em arquivos de `public` ou variáveis injetadas no navegador. O build copia somente as telas para `dist`, e `_routes.json` envia apenas `/api` e `/api/*` para a Function.

As Functions ficam em `functions/api/[[path]].js`, fora de `dist`. Use a integração Git ou uma publicação via Wrangler que inclua Functions. O upload estático pelo painel, isoladamente, não publica o proxy da API.

Confirme a URL realmente atribuída ao Pages e use essa origem em `APP_ORIGIN` antes do primeiro acesso. Um domínio novo exige atualizar essa variável. Previews em outro domínio precisam de ambiente e origem próprios para acessar a API.

## Primeiro acesso e conferência online

Com `REGISTRATION_TOKEN` configurado, a tela **Criar empresa** pede o código de convite. Guarde esse código em privado e entregue somente aos gestores autorizados. Depois, o administrador cadastra os colaboradores em **Equipe**.

Confira login, criação de projeto, importação do XML de demonstração, reabertura do projeto, otimização, ajuste manual, PDF e etiquetas. Entre em outra conta de empresa e confirme o isolamento. Confira logout, recuperação quando habilitada e persistência após reiniciar o servidor.

Para Google e recuperação por e-mail, configure os provedores usando a origem do Pages. O callback Google é `APP_ORIGIN/api/auth/google/callback`. O proxy preserva redirecionamentos e cookies. O início da autorização Google continua transitório e pressupõe uma instância do servidor durante esse fluxo.

## Testes e limites

A suíte desta revisão tem 70 testes. O caminho PostgreSQL usa o motor PostgreSQL embarcado PGlite para testar SQL e RLS com o papel restrito, junto ao servidor HTTP real. Os testes incluem importação, otimização, relatórios, aprovação, confirmação única de produção, isolamento, cadastro concorrente e migração. O proxy verifica corpo, sessão, origem, redirecionamento e PDF. A instalação remota e a conexão de runtime ainda precisam de teste depois de configurar as contas.

O banco Supabase recebeu verificação de schema, RLS e avisos de segurança. Isso não substitui o teste do servidor publicado nem a auditoria visual em dispositivos. O Dockerfile foi preparado, sem construção de imagem neste ambiente. O Codespaces continua disponível para testar com SQLite.

Compare com o Promob somente após resolver materiais e condições de estoque. Comandos e transferência para a Titanium continuam pendentes de homologação no equipamento.
