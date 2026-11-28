# Interface da Pontual — novembro de 2026

O sistema usa componentes nativos de interface, com estilos e ícones compartilhados. O acesso continua exclusivo à empresa configurada; os dados e as regras de corte são preservados.

## Direção visual

- Manrope variável, subconjunto Latin de 24.836 bytes, hospedada no próprio domínio. Fontsource 5.3.0; licença em `public/fonts/Manrope-LICENSE.txt`.
- Base clara: marfim `#f4f5f0`, superfícies brancas, texto grafite `#29372e`.
- Ações: verde `#2d503d`. Marca: dourado `#a79d67` em detalhes e áreas de orientação.
- Tema escuro: fundo `#111715`, superfície `#1b2420`, textos claros e contraste próprio.
- Ícones SVG locais, navegação agrupada, menu recolhível em celular e rolagem compatível com a paleta.
- Referências de organização, sem reutilizar seus ativos: Inventar/Fikri Studio (https://dribbble.com/shots/22320472-Inventar-Inventory-Management-Dashboard) e Programa (https://programa.design/blog/making-magic-with-programa-improving-interior-design-communications).

## Carregamento

O contorno do P é revelado em SVG. Um brilho atravessa a marca original e uma entrada vertical suave acompanha o estado real da aplicação. As mensagens são atualizadas quando iniciam a verificação de acesso, a consulta do catálogo e a consulta dos projetos. Importação, cálculo e validação têm indicadores próprios. Não há percentual inventado nem atraso mínimo para prolongar a animação. A preferência de reduzir movimento é respeitada.

## Desempenho

- Selecionar uma peça atualiza o inspetor e o destaque sem reconstruir a tela ou o SVG da chapa.
- O relatório é reutilizado enquanto a revisão não muda. Mover, girar, adicionar, retirar, transferir, desfazer/refazer e carregar outro plano invalidam o resultado correspondente.
- A versão de impressão de todas as chapas é construída ao imprimir e removida após a impressão. O atalho de impressão do navegador continua atendido.
- Projetos e peças exibem até 40 linhas por página. Busca e paginação mantêm todos os registros acessíveis.
- O índice de unidades é reutilizado e o arraste agrupa atualizações por quadro. A transformação da coordenada é obtida no início do arraste.
- Fonte local, sem bibliotecas externas de animação ou ícones. A renderização fora da área visível é adiada nas seções de apoio em telas maiores.

Essas mudanças reduzem trabalho repetido no navegador. Não eliminam a espera de rede nem o tempo de inicialização de um servidor suspenso. Não foi estabelecido um percentual de melhora em computador real da oficina.
