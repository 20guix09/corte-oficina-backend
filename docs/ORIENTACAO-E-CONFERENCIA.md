# Orientação e conferência na versão 1.5.0

## Posição exigida e giro adicional

O cadastro da peça passa a ter `rotacaoFixa`, em graus, independente de `giroPermitido`. As medidas originais do XML continuam disponíveis para etiquetas, bordas e conferência. O cálculo, a validação do servidor e a montagem manual usam a mesma regra de posição.

| Posição exigida | Giro adicional | Posições aceitas no plano |
| --- | --- | --- |
| 0° | Bloqueado | X igual à largura original, Y igual ao comprimento original |
| 90° | Bloqueado | X igual ao comprimento original, Y igual à largura original |
| 0° ou 90° | Permitido | As duas posições, quando as dimensões forem diferentes |

No perfil Pontual, a importação interpreta `PLATECUTTINGROTATE="Y"` como posição exigida a 90° e `N` como 0°. Ambos mantêm giro adicional bloqueado. Essa convenção foi inferida da correspondência observada entre peças do XML Vet Care e seu PDF. Ela ainda precisa ser confirmada pela oficina em relação ao veio e à face física. Não é uma especificação universal dos valores do Promob.

O perfil padrão conserva a interpretação anterior e bloqueia indicadores desconhecidos. `NONE` ou indicador ausente usa a permissão de giro do material. Outros indicadores ficam bloqueados, inclusive no perfil Pontual. A posição exigida pode ser corrigida na edição da peça, com nova validação do plano.

## Aplicar em projetos existentes

1. Entre como administrador e selecione Pontual em **Regras de corte → Convenção dos cadastros e orientação XML**.
2. Abra o projeto e use **Ver chapas do XML** para preparar os cadastros e atualizar a interpretação nas peças importadas.
3. Confira as peças que mostram **Posição exigida a 90°**. Compare desenho, veio, face e bordas com o projeto físico.
4. Gere uma nova revisão do plano e confira seu PDF.

A atualização é idempotente. Alterações manuais de orientação são preservadas. Projetos com produção confirmada conservam as peças produzidas. As revisões históricas mantêm geometria e ficha originais. Quando uma peça é atualizada, a revisão do projeto muda e as reservas pendentes são liberadas, exigindo nova revisão antes da aprovação.

## Conferência do Vet Care em 26/11/2026

A importação recebeu 142 linhas e 263 unidades, separadas em 17 grupos de material, acabamento, espessura, fornecedor e linha. Com o perfil Pontual, 21 unidades ficam com posição inicial a 90°. O fluxo real de importação, cálculo e relatório concluiu sem rejeitar as peças compridas.

Na simulação desta versão, o resultado foi 29 chapas novas, sem sobras anteriores, com refilos de 15 mm em cada lado, serra de 5 mm e limite de 6 fases. Esse número é somente um diagnóstico reproduzível sob essas condições. Não comprova economia em relação às 30 páginas do PDF do Promob.

O PDF fornecido soma 263 unidades nas contagens dos cabeçalhos. Essa conferência de total não substitui a correspondência individual de cada dimensão e material. Há diferenças que impedem uma comparação de eficiência equivalente.

| Referência do PDF | Diferença a conferir |
| --- | --- |
| Páginas 15, 16 e 17 | Marrom Claro 15 mm em formatos menores de 1600 × 600, 2640 × 1100 e 2750 × 1100 mm |
| Página 19 | Marrom Claro 18 mm em formato de 2750 × 900 mm |
| Marrom Claro 15 mm | O PDF soma 69 unidades. O XML tem 61 nessa cor e mais 8 em Verde 15 mm |
| Marrom Claro 18 mm | O PDF soma 19 unidades. O XML tem 14 nessa cor, mais 3 em Verde e 2 em Vermelho 18 mm |
| Rosa 18 mm | As páginas 25 a 28 mostram peças pequenas. Confirmar a origem física das chapas antes de contabilizá-las como compras novas |

As coincidências de quantidade não autorizam unir Verde ou Vermelho a Marrom Claro. A comparação final exige confirmar materiais, cadastrar as mesmas sobras físicas e seus refilos, conferir cada peça e considerar as mesmas condições de giro. Refilo interno e resto na fase continuam fora do modelo geométrico.

## Conferência do Elias

O XML separa 5 unidades em Branco 15 mm e 6 em Rosa 15 mm. O PDF agrupa as 11 em Branco 15 mm. A oficina informou que Rosa é branco de uma face e deve ficar separado. O sistema mantém essa separação enquanto a composição correta do pedido não for esclarecida.

O cadastro especial ISOPOR também exige conferir o formato físico. No lote correspondente ele mede 2440 × 2150 × 18 mm, enquanto o XML contém outro formato. O apelido não determina sozinho o tamanho nem a composição da chapa.

## Repetir a conferência local

Com Node.js 24 e as dependências instaladas, execute na raiz do projeto.

```bash
node qa/conferir-xml.mjs /caminho/pedido.xml
```

O script usa servidor e banco em memória, aplica o perfil Pontual e a configuração de simulação descrita acima, e gera `resumo.json`, `plano.json` e `plano.pdf` em `tmp/conferencia-xml`. Para escolher outra pasta, passe seu caminho como segundo argumento. A pasta padrão é ignorada pelo Git.

O resumo inclui a assinatura SHA-256 da entrada e as condições do cálculo. Guarde o XML e os relatórios em local privado. Os pedidos reais usados na conferência não acompanham este pacote.
