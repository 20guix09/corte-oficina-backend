# Operação Pontual

## Acesso e pedidos

O administrador cadastra os acessos em **Equipe**. Use contas individuais e o perfil necessário: administrador, planejador ou operador (consulta). A instalação Pontual não permite criar outra empresa pelo cadastro público.

1. Crie um projeto e importe o XML do pedido. Confira as linhas rejeitadas antes de continuar.
2. Confira o material, o acabamento, a espessura, as dimensões e o veio. Rosa representa Branco de uma face e permanece separado de Branco. ISOPOR é o apelido de uma chapa de dimensão especial; confirme o tamanho, não substitua automaticamente por Branco 18 mm.
3. Revise as chapas e as sobras disponíveis. Uma sobra deve existir fisicamente e estar disponível no estoque para entrar no plano.
4. Gere alternativas e compare chapas novas, aproveitamento, sobras úteis e peças sem posição. Salve qualquer ajuste manual para reconstruir e validar a sequência.
5. Na seção **Revisão e saída**, baixe o **pacote de conferência ZIP**. Ele reúne plano PDF, etiquetas PDF, sequência JSON/CSV e manifesto com os hashes dos arquivos. Todos usam a mesma ficha preservada no plano. Planos de uma revisão anterior não geram esse pacote: consulte seus PDFs ou gere uma nova revisão.
6. Confira com o operador. A aprovação no sistema registra a revisão do plano; não representa homologação do programa da máquina.
7. Confirme a produção e registre as sobras somente após os cortes e a conferência física. Essa ação consome as sobras reservadas e bloqueia a edição do plano produzido.

## Limite da integração Titanium

O sistema valida a geometria de cortes passantes no bloco de cada etapa, materiais, giro, serra e limites implementados. Ele lê os `.lote` de referência e gera uma sequência de conferência. **Ainda não gera um programa `.lote` homologado para executar na seccionadora.** Renomear JSON, CSV ou ZIP não cria esse programa.

O levantamento recebido identifica a SCM Tecmatic STAR GII 3.4, supervisório Titanium 1.4.4 e plugin SCM Titanium 1.0.0. São versões de componentes diferentes. As configurações do plano devem corresponder ao trabalho comparado; o exemplo mais recente informa serra de 5 mm, refilo interno de 5 mm, resto de fase de 2,1 mm, seis fases e empilhamento de 60 mm.

Os exemplos recebidos possuem comandos de recorte e mudança de abrangência (`U*`, `V*`, `RS`, `S`). A conversão da árvore geométrica em comandos nativos, incluindo sobremetais, ainda exige implementação e verificação. Um manual de outro supervisório não basta para certificar essa conversão.

O aceite da integração será: arquivo nativo gerado → abertura e conferência visual no Titanium, sem executar → corte piloto supervisionado. Nenhum operador fixo precisa ser cadastrado para esse teste; realiza-o o responsável que estiver operando a máquina.

## Backup privado do PostgreSQL/Supabase

O script administra apenas as tabelas da aplicação no esquema `corte_oficina`. Inclui contas (com hashes de senha), projetos, peças, planos, estoque, configurações e vínculos Google. Não inclui sessões, tokens de recuperação, variáveis do Render/Cloudflare, arquivos de outros serviços ou configuração de infraestrutura. Após restaurar, todos entram novamente no sistema.

Use Node 24, `npm ci` e uma conexão privada `DATABASE_URL` com TLS configurado como no servidor. Defina `BACKUP_PASSPHRASE` em seu terminal privado ou em um arquivo `.env` ignorado pelo Git; use uma senha longa, guardada separadamente. Não envie a senha na conversa nem a coloque na linha do comando.

```sh
npm run backup -- create pontual-2026-12-07.pontual-backup
npm run backup -- verify pontual-2026-12-07.pontual-backup
```

O arquivo usa AES-256-GCM com chave derivada por scrypt, salt e nonce aleatórios. O script não substitui arquivos existentes. A leitura usa uma transação consistente, incluindo as empresas separadamente sob RLS. `verify` confere senha, autenticidade e estrutura sem conectar ao banco; não substitui um ensaio de restauração.

Guarde uma cópia fora do computador de operação. A execução é manual: esse script **não configura agendamento automático**. A rotina sugerida é diária e antes de atualizações; a frequência e retenção devem acompanhar a quantidade de pedidos da oficina.

### Ensaio de restauração

1. Prepare um PostgreSQL separado e vazio e aplique, em ordem, as migrações de `supabase/migrations/`.
2. Configure `DATABASE_URL` para esse destino de ensaio e a mesma `BACKUP_PASSPHRASE`. Confira o destino antes de continuar.
3. Execute:

```sh
npm run backup -- restore pontual-2026-12-07.pontual-backup --confirm-empty-target
```

4. O script rejeita destino com empresas existentes, sem apagar ou substituir registros. Qualquer falha de inserção desfaz toda a restauração.
5. Suba uma instância de teste contra esse banco, usando o `INSTALLATION_COMPANY_ID` original. Confira login, quantidade de projetos, estoque, revisão de um plano e PDFs.
6. Mantenha as credenciais de infraestrutura em seu gerenciador de senhas. Não altere o banco de produção para realizar esse ensaio.

Os testes automatizados exercitam restauração em PostgreSQL embarcado; a recuperação do ambiente hospedado precisa de um ensaio separado com as configurações reais. Backups maiores que 100 MB exigem a ferramenta nativa de backup do PostgreSQL.
