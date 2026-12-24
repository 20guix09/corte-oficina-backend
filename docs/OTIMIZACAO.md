# Busca de planos de corte

Na tela do projeto, **Gerar plano de corte** inicia o cálculo equilibrado em um clique. **Mais opções → Ajustar tempo de busca** oferece busca rápida (até 3 s), equilibrada (até 10 s) e aprofundada (até 30 s). O prazo limita a busca; preparação, comunicação e gravação podem acrescentar tempo. A busca pode terminar antes do prazo. **Parar busca** mantém o melhor pedido completo encontrado. Se ainda não existir um pedido completo, a tarefa termina sem salvar um plano parcial.

## Objetivo e comparação

1. Menor custo de compra das chapas novas, em centavos. Se algum formato compatível estiver sem preço ou com preço zero, aquele grupo é comparado pela quantidade de chapas novas. Zero significa preço não informado.
2. Preservação de sobras úteis. Com estoque de sobras anteriores, compara-se primeiro o saldo de área útil, descontando o material consumido desse estoque. Sem sobras anteriores, prioriza-se a maior sobra inteira e depois a área útil total. Assim, abrir uma sobra extra não cria um ganho artificial de área.
3. Menos cortes e menos chapas manuseadas, como desempate.

Custos de mão de obra, tempo da máquina, frete e valorização comercial dos retalhos não estão precificados. Os materiais, acabamentos, fornecedores, linhas e espessuras continuam separados. Rosa e Branco não são reunidos automaticamente.

A busca alterna ordenações determinísticas e aleatórias reproduzíveis, orientações permitidas, faixas X/Y, escolha de formatos por preço ou preço por área, transferência para espaços existentes e reconstrução de grupos de duas a quatro chapas. Cada solução aceita é conferida quanto às unidades, posições, refilos, serra, veio e árvore de cortes passantes. O plano anterior compatível é usado como ponto de partida; até vinte revisões recentes são consideradas quando nenhuma base específica é selecionada.

O sistema também agrupa tiras longas e tenta aproveitar o espaço lateral de várias tiras em conjunto. Testa os dois eixos sem liberar giros. Antes de salvar, confere novamente a árvore de cortes das peças e o balanço de áreas. A sequência permanece restrita à conferência geométrica.

## O que pode ser comprovado

Além do limite por área, o cálculo automático pode comprovar um mínimo por incompatibilidade de dimensões. Para grupos sem sobras e com posições fixas, soma a largura da serra a cada dimensão de peça e de chapa. Uma mochila inteira por eixo limita a soma de pesos de peças em linha. No corte passante, somam-se as capacidades necessárias no eixo de separação e toma-se o máximo no outro. Assim, o produto dos limites por eixo comporta a soma dos produtos de pesos das peças de uma chapa. O sistema testa pesos inteiros, sempre verificando a capacidade antes de usá-los. Ao alcançar o limite de tempo ou tamanho, mantém o melhor limite já demonstrado.

O relatório por pedido identifica os itens sem cotação, as sobras consumidas e a diferença para a primeira tentativa completa da própria busca. O valor estimado exclui mão de obra, transporte e custos de operação. Preços de referência associados alteram os próximos cálculos, preservando a revisão e as dimensões originais.

O painel distingue **melhor custo encontrado** de **menor custo de compra comprovado**. A prova ocorre somente quando o custo encontrado coincide com um limite inferior matemático: relaxação por área útil, estoque disponível, menor preço e menor preço por área. Esse limite admite encaixe perfeito; normalmente não é alcançável. Não representa uma sugestão de corte.

A coincidência comprova apenas o custo de compra para as entradas consideradas. Não comprova melhor disposição, melhores sobras, tempo de máquina nem ótima sequência. Não há solver exato global integrado. A pesquisa é heurística e limitada em tempo.

## Execução e recuperação

O cálculo roda em worker separado do servidor HTTP, com limite de duas tarefas simultâneas no processo e uma por empresa. Progresso e interrupção exigem sessão e isolamento da empresa. A gravação reconfere versões do pedido, das regras e dos estoques utilizados. O resultado permanece em revisão.

As tarefas em andamento ficam na memória da instância: reiniciar o servidor interrompe uma tarefa ainda não salva. Planos já salvos permanecem no banco. Ao perder a conexão, consulte o histórico do projeto antes de iniciar novamente. Esta implementação destina-se à instância única atual; múltiplas réplicas exigem uma fila compartilhada.

## Validação da versão

Testes cobrem escolha econômica entre tamanhos/preços diferentes, preços ausentes, limites inferiores, conservação de estoque de sobras, manutenção de planos anteriores, vinte pedidos variados, cancelamento com pedido completo, isolamento de empresas e recusa de gravação após alteração concorrente de peças. Os testes de navegação exercitam a nova tarefa assíncrona com API real e banco local.

A otimização geométrica não libera a máquina. As limitações documentadas da integração Titanium, do refilo interno/resto de fase e de pinças/apoios continuam exigindo validação técnica.

### Comparação local de 08/12/2026

Referência: motor do commit `cf2c6d4`, 80 alternativas por material; nova busca aprofundada com até 1600 alternativas por material e 30 s, preservando o resultado de referência como base. Foram mantidos os mesmos materiais, peças, orientações e refilos dos cenários de conferência de 04/12. No cenário com sobras, as quatro sobras de referência estavam disponíveis nos dois motores. Custos não cadastrados.

| Cenário | Unidades | Chapas novas antes → depois | Sobras anteriores usadas antes → depois | Cortes antes → depois |
| --- | ---: | ---: | ---: | ---: |
| Elias | 21 | 6 → 6 | 0 → 0 | 33 → 33 |
| Vet Care sem sobras | 263 | 29 → 29 | 0 → 0 | 383 → 384 |
| Vet Care com sobras | 263 | 26 → 26 | 3 → 4 | 383 → 396 |

Sem sobras anteriores, o Vet Care preservou mais 0,584378 m² de retalhos úteis. Com sobras, a área útil final aumentou 1,500300 m², mas foram consumidos 0,924520 m² adicionais de estoque anterior: o ganho líquido foi 0,575780 m². Houve mais cortes, conforme o desempate que prioriza sobras. Não houve redução comprovada na compra de chapas nesses pedidos, nem comparação equivalente concluída com o Promob. Tempos locais não representam o desempenho do servidor gratuito.

Verificação da versão: 142 testes aprovados e build do Cloudflare Pages concluído.
