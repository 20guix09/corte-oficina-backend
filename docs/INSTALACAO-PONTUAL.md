# Instalação exclusiva da Pontual

O serviço publicado atende somente à Pontual. Não existe cadastro público de empresas e o convite antigo não cria empresas nem usuários. A administração usa a tela Equipe para cadastrar acessos individuais, com os perfis administrador, planejador ou operador. Cada pessoa entra com seu e-mail e senha; não há senha padrão compartilhada.

## Configuração do servidor

- `INSTALLATION_COMPANY_ID`: ID da empresa Pontual já existente no banco privado. Obrigatório em produção. Não enviar para o frontend.
- `INSTALLATION_NAME=Pontual`: nome apresentado nas opções de acesso.
- `DATABASE_URL`, `APP_ORIGIN`, `PROXY_TOKEN` e `COOKIE_SECURE=true`: permanecem obrigatórios em produção.
- `REGISTRATION_TOKEN`: não é necessário e não tem efeito na instalação exclusiva.

O servidor recusa iniciar com uma empresa inexistente ou sem administrador. Outra oficina exige sua própria instalação e a configuração técnica de uma empresa e de um administrador, sem usar a conta ou os dados da Pontual.

## Preservação dos dados

A ativação reaproveita o ID da empresa e a conta administrativa já cadastrada. Apenas o nome da empresa passa a ser Pontual. Não altera e-mail, senha, IDs, projetos, peças, chapas, planos ou sobras. Não faz migração nem importação de outro sistema. O vínculo da instalação é explícito; não escolhe automaticamente a primeira empresa do banco.

O modo exclusivo verifica a empresa no login por senha, na criação de sessões Google, nas sessões já existentes e na recuperação de senha. Um cookie ou token de outra empresa não autoriza acesso nesta instalação. Informar outro `company_id` no cadastro de equipe não muda o vínculo: o servidor usa a empresa do administrador autenticado.

## Acesso e recuperação

A administração cria os usuários em Equipe. Planejadores editam projetos e planos; operadores consultam e imprimem. Só administradores podem criar outros acessos ou emitir links de recuperação para colaboradores. A troca de senha exige a senha atual e revoga as sessões existentes. Links de recuperação expiram e são consumidos uma única vez.

O login Google e a recuperação por e-mail continuam opcionais e dependem de configuração própria. Google só pode autenticar ou vincular usuários já cadastrados na Pontual. A instalação não usa Supabase Auth e não compartilha senhas com a EVG: segue apenas o modelo operacional de acesso administrado.

## Escopo desta atualização

Backend, configuração de publicação e remoção funcional do link de criar empresa. A logo original e a paleta Pontual já compõem a base visual: dourado oliva, grafite e superfícies claras, com ações em dourado escuro para legibilidade. As cores das peças e cortes do desenho técnico permanecem preservadas. O layout segue a referência enviada: navegação lateral, indicadores e tabelas com espaçamento. O botão Claro/Escuro aparece na entrada e no cabeçalho; a preferência é salva apenas neste navegador. O modo claro é o padrão inicial. Rolagem, modais, formulários e foco acompanham o tema, sem alterar as cores técnicas do plano nem a impressão.

O núcleo genérico usado pelos testes continua disponível através de `createSystem` sem ID fixo e do modo local de desenvolvimento. O servidor de produção exige a instalação exclusiva e não pode usar esse modo genérico.
