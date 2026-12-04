# Sequência física e teste da Titanium

## Implementado

O plano salvo pode ser convertido em uma sequência de conferência, com identificação de blocos, dependência entre operações, cotas locais, perda da serra e filhos de cada divisão. Uma operação somente usa um bloco produzido por uma operação anterior. Cada corte atravessa integralmente o bloco corrente.

O gerador confere novamente a árvore salva, as peças originais, os materiais, as orientações permitidas, o alcance e o limite de fases. Uma árvore adulterada é rejeitada, sem reconstrução silenciosa na exportação. A soma das áreas das peças, sobras, descartes e faixas da serra deve conservar a área de entrada.

Quando possível, a sequência inclui a preparação dos quatro refilos externos a partir da chapa bruta, tentando as duas ordens de eixos. Se um refilo for menor que a serra ou o alcance impedir a preparação, o arquivo identifica a entrada como área útil já preparada e mantém a preparação externa como pendência.

A cota local usa a borda inicial do bloco no desenho e indica o início da faixa consumida pela serra. A margem externa representa o total retirado, incluindo essa faixa. Essas definições geométricas NÃO estabelecem a referência de medida do painel Titanium.

Refilo interno, resto de fase, fases máximas da máquina e altura máxima do pacote podem ser registrados no perfil. Os dois primeiros ainda não têm sua reserva e retrabalho simulados. O limite de fases do plano não pode ultrapassar o limite configurado do controlador. A sequência considera uma chapa por vez e assinala espessuras maiores que a altura máxima. Não há empilhamento automático.

Planos antigos não recebem parâmetros retroativos. A ausência aparece como pendência. A aprovação no aplicativo não altera `liberadoParaMaquina: false`.

## Saídas de conferência

No plano salvo, use **Baixar sequência de conferência**. A API fornece:

```
GET /api/projetos/:id/planos/:planId/sequencia
GET /api/projetos/:id/planos/:planId/sequencia?formato=csv
```

As rotas exigem sessão da própria empresa e preservam a revisão original das peças. O JSON inclui SHA-256 do conteúdo canônico, sem o campo `integridade`. A assinatura detecta alteração; não prova autoria nem homologação. O CSV neutraliza fórmulas e contém aviso de não execução. Nenhum desses arquivos é um `.lote`.

Para repetir um cenário local, sem alterar produção:

```bash
node qa/conferir-xml.mjs pedido.xml tmp/conferencia cenario.json
```

O terceiro argumento é opcional. O cenário aceita `maquina`, `refilos`, `formatos` e `sobras`. Os formatos e sobras são associados ao nome literal do acabamento e à espessura; o script não reúne acabamentos diferentes. Gera resumo, plano, PDF e sequência JSON/CSV. Custos sem preços cadastrados não demonstram economia financeira.

## Parte nativa ainda bloqueada

A estrutura XML Version1 e as etiquetas da referência são reconhecidas. O emissor nativo ainda depende de uma especificação verificável dos comandos do controlador instalado:

- Se RY/RX/RU/RV/RS incluem a serra ou representam somente o refilo líquido.
- Qual bloco e referência são delimitados por `U*` e `V*` com valor e quantidade zerados.
- Como a retomada de um ramo anterior altera a referência no painel.
- Onde são exigidos refilo interno e resto de fase e seu efeito sobre os blocos.
- Limites de apoio e pinças para blocos estreitos e reposicionamento.

Inferir essas regras de um lote com várias fases não comprova sua execução. XML estruturalmente válido também não comprova medidas de corte corretas. Não existe um emissor `.lote` liberado nesta versão.

## Procedimento futuro no computador da oficina

Depois da implementação e validação do emissor nativo:

1. Baixar o pacote de homologação pelo navegador ou transferi-lo ao computador da oficina. O controlador lê um arquivo local; não precisa acessar o site.
2. O operador copia o `.lote` e as imagens de etiquetas, se presentes, à pasta `lotes` da instalação Titanium já utilizada. Confirmar o caminho local e preservar os trabalhos existentes.
3. Abrir para visualização pelo procedimento do fabricante, sem iniciar o ciclo. Conferir peças, materiais, faces, medidas, veios, refilos, sequência e sobras contra o PDF e a planilha.
4. Com desenho e sequência coincidentes, o operador/técnico define o corte piloto supervisionado, conforme o procedimento de segurança do equipamento.
5. Medir peças e sobras e registrar controlador, perfil, revisão e assinatura do pacote testado. Só então definir liberação para produção.

Não renomear JSON/CSV para `.lote` nem enviá-los como programas de máquina. Acesso remoto e cópia automática não são pré-requisitos para o primeiro teste; automatizar a transferência é uma etapa posterior.

Referência de diretório e configurações: [documentação oficial Promob](https://suporte.promob.com/hc/pt-br/articles/31120896555409-Cut-Pro-Gerenciadores-de-Corte-da-SCM-SCM-Titanium-Manager-Cut).
