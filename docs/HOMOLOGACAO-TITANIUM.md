# Preparação da integração Titanium

## O que está disponível

O sistema lê arquivos Titanium `.lote` e compara as etiquetas com o XML do projeto. Também dispõe de uma ferramenta local que gera um inventário dos materiais, programas e tipos de comando, preservando os valores originais e a assinatura SHA-256 do arquivo recebido.

```bash
node qa/auditar-lote.mjs /caminho/referencia.lote /caminho/pedido.xml
```

O XML é opcional. A saída padrão é `tmp/auditoria-titanium/auditoria.json`. Um terceiro argumento permite escolher outra pasta. `execucaoValidada` permanece falso. O script somente lê os arquivos, sem cadastrar estoque ou enviar comandos.

A leitura do XML preserva a coleção `UniqueIdCollection` para associar os códigos individuais do lote às linhas agrupadas. A associação exige uma coleção completa e sem duplicatas; medidas iguais, sozinhas, não identificam uma peça. A conferência também aponta diferenças de quantidade por código.

Foi implementada a geração da sequência geométrica por blocos, com refilos externos quando viáveis, cotas locais, dependências e conferência de área. Ela é uma saída de revisão JSON/CSV, não um programa nativo. Consulte [Sequência física e teste](SEQUENCIA-E-TESTE-TITANIUM.md) para os parâmetros registrados, limites e procedimento no computador da oficina.

## Estrutura observada no par Elias

| Campo | Observação no arquivo de referência |
| --- | --- |
| Formato | XML Titanium Version1 |
| Materiais | 5 |
| Programas | 5 |
| Unidades etiquetadas | 21 |
| Registros de comando | 61 |
| Tipos presentes | RY, Y, RX, X, U*, RU, U, V*, RV, V, RS e S |

Esses registros ainda não têm sua semântica de execução confirmada. A quantidade de registros não deve ser apresentada como quantidade de cortes físicos. Mesmo que um arquivo novo tenha estrutura XML válida, isso não valida movimentos, posicionamento de blocos ou execução no controlador.

## Trabalho necessário para o exportador

1. Confirmar o modelo e a versão do controlador, a unidade, a origem dos eixos e a orientação inicial da chapa.
2. Documentar cada tipo de comando, incluindo refilos, reinício de referência, troca de eixo, repetição, empilhamento e significado dos sufixos como `*`.
3. Relacionar comandos conhecidos a desenhos simples de uma peça, uma faixa e duas fases. Validar a interpretação com o operador ou a documentação do controlador.
4. Modelar o refilo interno, resto na fase, pinças, apoio e limites físicos que ainda não participam do cálculo.
5. Converter a árvore de cortes para referências locais de cada bloco. As posições globais do desenho não são automaticamente posições para o painel.
6. Gerar arquivos de teste e comparar a interpretação de ida e volta com casos conhecidos. Conferir etiquetas, sobras e identificação de programas.
7. Validar no simulador do controlador, quando disponível, e em teste acompanhado pelo operador antes do uso normal.

Depois dessa validação, a transferência automática pode ser feita por um agente instalado no computador da oficina. Ele deverá baixar somente trabalhos liberados, verificar integridade, evitar envio duplicado e registrar o recebimento. A cópia para a pasta da máquina é uma etapa posterior à validação do formato de comandos.

## Critério para liberar

Uma revisão aprovada no aplicativo demonstra validação pelas regras atualmente implementadas. A liberação para a máquina dependerá também da validação do exportador para o controlador específico e do teste físico. A versão atual entrega planejamento, relatórios, leitura de referência e sequência geométrica de conferência, com o emissor nativo e a homologação física ainda pendentes.
