# radar-caixa

Página (`index.html`) para encontrar, analisar e verificar imóveis à venda da Caixa: mapa e
filtros, score de oportunidade, viabilidade financeira, análise de matrícula e edital, checklist
e um guia do leilão do início ao fim.

## Como usar

1. Baixe as listas em https://venda-imoveis.caixa.gov.br/sistema/download-lista.asp
   e salve na pasta `data/`. Não precisa renomear nem apagar nada: entre arquivos como
   `Lista_imoveis_SP.csv` e `Lista_imoveis_SP (5).csv`, o script usa o mais recente
   (pela data de geração escrita no próprio CSV).
2. Ajuste os estados, os critérios e as premissas de viabilidade em `src/mandates.py`.
   Eles viram os valores padrão dos filtros; nenhum imóvel é descartado.
3. Gere a página:

   ```
   .venv\Scripts\python src\gerar_dashboard.py              # geocodifica por até 20 min e gera o HTML
   .venv\Scripts\python src\gerar_dashboard.py --minutos 0  # geocodifica tudo, sem limite de tempo
   .venv\Scripts\python src\gerar_dashboard.py --sem-geo    # só regenera o HTML usando o cache
   ```

4. Abra o `index.html` no navegador.

## O que tem na página

- **Radar:** as melhores oportunidades do seu mandate, ordenadas pelo **score de oportunidade**
  (0–100), além de um resumo por cidade.
- **Explorar:** mapa e tabela com filtros (cidade, preço, desconto, tipo, modalidade, score, TIR,
  risco, preço abaixo da mediana), ordenação e exportação para CSV.
- **Ficha do imóvel:**
  - **Visão geral:** dados, score detalhado, sinais de atenção, R$/m² comparado aos imóveis
    Caixa parecidos, mapa, Google Maps e Street View.
  - **Viabilidade:** revenda e aluguel, lance máximo para a sua meta, sensibilidade e gráfico do
    patrimônio comparado a uma aplicação financeira.
  - **Matrícula e edital:** envie PDF, Markdown ou texto. A página extrai o texto (com **OCR**
    para PDFs escaneados) e destaca penhora, indisponibilidade, usufruto, ações, consolidação,
    leilões negativos, quem paga as dívidas, ocupação, comissão, prazos e penalidades. Também
    monta o histórico de atos (R./AV.).
  - **Checklist:** 19 itens de verificação antes e depois do lance, salvos por imóvel.
- **Guia do leilão:** passo a passo em 11 etapas, modalidades de venda, custos além do preço,
  sinais de alerta e glossário.

Favoritos, premissas, checklist e documentos ficam salvos **só no seu navegador**: nada é
enviado para servidor. As bibliotecas de PDF e OCR são baixadas da internet na primeira vez que
você envia um documento.

### Score de oportunidade

O score é a soma de quatro partes: **desconto** (até 25 pontos), **retorno na revenda** (até 25),
**preço vs. comparáveis** (até 20; R$/m² comparado à mediana de imóveis Caixa do mesmo tipo no
bairro ou na cidade) e **segurança e liquidez** (até 30; modalidade, financiamento, tipo e dados
completos). Serve para decidir o que estudar primeiro, não para decidir a compra.

## Localização no mapa

A geocodificação usa o OpenStreetMap (Nominatim, limite de 1 consulta/s):

- **cidade**: sempre. Todo imóvel aparece pelo menos no centro da cidade.
- **rua, ou bairro se a rua não for encontrada**: só para os imóveis do mandate + o pré-filtro
  `geo_detalhada` do `mandates.py`. Quando o bairro não existe no mapa, o script tenta o nome
  simplificado e depois a rua sem número.
- Os demais imóveis ficam no centro da cidade. Use `--todos-enderecos` para detalhar todos
  (leva mais de 1 hora).

As consultas ficam salvas em `data/cache_geocode.json`, então cada execução só consulta os imóveis novos.

## Versões

- `index.html`: versão atual (código em `src/v2/`).
- `v1/index.html`: versão anterior, mantida como checkpoint (código em `src/v1/`, tag git `v1`).
  É gerada junto, com os mesmos dados.

## Outros scripts

- `src/filtrar_imoveis.py` lista os imóveis dentro do mandate e salva `data/imoveis_filtrados.csv`.
- `src/opcional/` tem os scripts de download automático. São opcionais, porque o site da Caixa costuma bloquear esse tipo de download.
