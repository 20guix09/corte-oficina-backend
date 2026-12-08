# Módulos, fitas e primeiro corte

Em **Peças → Editar**, informe o **Módulo / agrupamento**, como `6293 — Bancada aberta`, e use o seletor visual de fitas: clique no lado **Superior, Direita, Inferior ou Esquerda** do desenho e escolha o acabamento. A lista reúne as fitas já informadas nas peças do projeto. Para um acabamento novo, escolha **+ Nova fita**, informe o nome uma vez e clique em **Aplicar nova fita**. Ele fica disponível nos demais lados; após salvar a peça, também nas outras peças do projeto. Escolha **Sem fita** para retirar uma aplicação. A seleção só é gravada ao salvar a peça; cancelar mantém o cadastro anterior. Os lados se referem à peça nas dimensões originais (X horizontal, Y vertical), antes do giro no plano.

Cada acabamento distinto informado recebe uma referência B1, B2 etc. Os códigos ficam nos lados do desenho da etiqueta e a legenda identifica o acabamento. Fita e chapa podem ter cores diferentes. A referência B1/B2 é local a cada etiqueta. Estes dados são cadastrais: não alteram dimensões da peça nem descontam espessura de fita no cálculo.

O XML aproveita o agrupamento descrito no item pai, quando presente. A importação não presume que o material da chapa seja a fita e não traduz automaticamente FITA_BORDA_1/2/3/4 para lados geométricos; a convenção desses campos não foi confirmada. A informação de bordas original continua preservada. Selecione as fitas por lado para a legenda gráfica.

Etiquetas com esses dados continuam em **100 × 60 mm**, incluindo observação e referência de giro. Os dados ficam preservados em cada revisão. Após editar a ficha, gere outra revisão do plano para imprimir as novas informações. Revisões antigas continuam com os dados anteriores.

No editor, selecione uma chapa e clique em **Primeiro corte**. Escolha **Horizontal** (linha da esquerda para a direita) ou **Vertical** (linha de cima para baixo). A operação reorganiza apenas as unidades dessa chapa, no mesmo estoque, respeitando a orientação/veio, serra, refilos, alcance e fases. As demais chapas permanecem no plano. Cria outra revisão em análise; não substitui a revisão anterior.

A escolha refere-se ao primeiro corte **interno da área útil**, após os refilos externos. Não implica girar as peças nem apenas inverter a ordem da lista de passos. Se não for encontrado encaixe válido na mesma chapa com essa direção, a alteração é recusada. Uma falha de busca limitada não prova impossibilidade matemática. A nova direção pode alterar sobras e quantidade de cortes; confira o resultado antes de aprovar.

Salve alterações manuais antes de usar a opção. Um plano já produzido não pode ser recalculado. A direção escolhida é preservada nas validações manuais seguintes da revisão.

Esses recursos não geram o programa nativo do Titanium; as limitações da integração permanecem documentadas.
