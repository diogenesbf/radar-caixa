# radar-caixa

Dashboard (`index.html`) com mapa e filtros dos imóveis à venda da Caixa.

## Como usar

1. Baixe as listas em https://venda-imoveis.caixa.gov.br/sistema/download-lista.asp
   e salve na pasta `data/`. Não precisa renomear nem apagar nada: entre arquivos como
   `Lista_imoveis_SP.csv` e `Lista_imoveis_SP (5).csv`, o script usa o mais recente
   (pela data de geração escrita no próprio CSV).
2. Ajuste os estados e os critérios em `src/mandates.py`. Eles viram os valores padrão
   dos filtros; nenhum imóvel é descartado.
3. Gere o dashboard:

   ```
   .venv\Scripts\python src\gerar_dashboard.py              # geocodifica por até 20 min e gera o HTML
   .venv\Scripts\python src\gerar_dashboard.py --minutos 0  # geocodifica tudo, sem limite de tempo
   .venv\Scripts\python src\gerar_dashboard.py --sem-geo    # só regenera o HTML usando o cache
   ```

4. Abra o `index.html` no navegador.

## Localização no mapa

A geocodificação usa o OpenStreetMap (Nominatim, limite de 1 consulta/s):

- **cidade**: sempre. Todo imóvel aparece pelo menos no centro da cidade.
- **rua, ou bairro se a rua não for encontrada**: só para os imóveis do mandate + o pré-filtro
  `geo_detalhada` do `mandates.py` (cidades de interesse, Venda Direta Online/Venda Online, desconto ≥ 35%).
  Quando o bairro não existe no mapa, o script tenta o nome simplificado e depois a rua sem número.
- Os demais imóveis continuam no dashboard e filtráveis, mas ficam no centro da cidade.
  Use `--todos-enderecos` para detalhar todos (leva mais de 1 hora).

Com o pré-filtro, cada execução leva poucos minutos, porque só os imóveis novos são consultados.
As consultas ficam salvas em `data/cache_geocode.json`, então cada execução continua de onde a anterior parou.
Pontos sobrepostos são agrupados; clique no grupo para expandir.

## Viabilidade

A aba **Viabilidade** (ou o botão "Calcular" na lista) simula dois cenários para cada imóvel:

- **Revenda (flip):** lucro líquido, TIR anual, retorno no período, capital necessário e o
  **preço máximo** que ainda entrega a TIR alvo. Mostra também a memória de cálculo completa
  (comissão, ITBI, cartório, reforma, condomínio/IPTU, corretagem, IR sobre ganho de capital
  e financiamento SAC/PRICE) e uma tabela de sensibilidade (preço de venda × prazo).
- **Aluguel:** aluguel estimado, sobra mensal, rentabilidade bruta e líquida, payback, TIR com
  venda no fim do horizonte e um gráfico do patrimônio comparado a aplicar o mesmo dinheiro.

As premissas padrão ficam em `viabilidade` no `src/mandates.py`. Na página dá para mudar as
gerais (valem para todos) e as de cada imóvel (preço/lance, revenda, aluguel, reforma, débitos,
desocupação); tudo fica salvo no navegador. A lista ganha as colunas **Lucro rev.** e **TIR rev.**
e o filtro **TIR revenda mín.**

São estimativas para triagem. Antes de dar lance, confira o edital, a matrícula e a situação de ocupação.

## Outros scripts

- `src/filtrar_imoveis.py` lista os imóveis dentro do mandate e salva `data/imoveis_filtrados.csv`.
- `src/opcional/` tem os scripts de download automático. São opcionais, porque o site da Caixa costuma bloquear esse tipo de download.
