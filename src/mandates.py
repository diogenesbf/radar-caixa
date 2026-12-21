# Critérios de interesse. No dashboard eles viram os VALORES PADRÃO dos filtros
# (botão "Padrão do mandate"); nenhum imóvel é descartado, tudo pode ser filtrado na página.
MANDATE = {
    # Estados cujas listas (data/Lista_imoveis_<UF>.csv) serão carregadas
    "estados": ["SP", "PB"],
    "preco_min": 50_000,
    "preco_max": 250_000,
    "desconto_min": 35.0,  # % mínimo de desconto
    "modalidades": [
        "Venda Direta Online",
        "Venda Online",
        "Licitação Aberta",
    ],
    # Deixe a lista [] vazia se quiser todas as cidades do estado
    "cidades_interesse": {
        "SP": [
            "OSASCO",
            "CARAPICUIBA",
            "BARUERI",
            "COTIA",
            "ITAPEVI",
            "JANDIRA",
            "SAO PAULO",
            "SOROCABA",
            "MAIRIPORA",
            "INDAIATUBA",
            "ITATIBA",
            "VALINHOS",
        ],
        "PB": [
            "JOAO PESSOA",
            "CABEDELO",
            "CONDE",
        ],
    },
    # Mude para True se quiser apenas imóveis que aceitam financiamento
    "somente_financiamento": False,
    # Pré-filtro da localização detalhada (rua/bairro), que é a parte lenta da geração.
    # Recebem rua/bairro: os imóveis do mandate acima + os que passam neste filtro.
    # Os demais continuam no dashboard, mas marcados no centro da cidade.
    "geo_detalhada": {
        "somente_cidades_interesse": True,
        "modalidades": ["Venda Direta Online", "Venda Online"],
        "desconto_min": 35.0,
    },
    # Premissas PADRÃO da aba "Viabilidade". Todas podem ser alteradas na própria página
    # (gerais e por imóvel); estes são só os valores iniciais. Percentuais em %.
    "viabilidade": {
        # Aquisição
        "itbi_pct": 3.0,                 # SP capital e João Pessoa: 3%
        "registro_pct": 1.5,             # registro / escritura em cartório
        "comissao_pct": {"Leilão SFI - Edital Único": 5.0},  # leiloeiro, por modalidade (confira no edital)
        "reforma_m2": 300,               # R$/m² de reforma (sobre a área privativa)
        "area_padrao_m2": 50,            # usada quando a área não vem na descrição
        # Custos mensais enquanto o imóvel é seu
        "condominio_mensal": {"Apartamento": 400},  # R$/mês, por tipo de imóvel
        "iptu_anual_pct": 0.3,           # % do valor de avaliação por ano
        # Revenda
        "meses_revenda": 8,              # da compra até receber a venda (inclui reforma)
        "desconto_venda_pct": 10,        # vende por (avaliação - X%)
        "corretagem_pct": 6,
        "ir_ganho_pct": 15,              # ganho de capital, pessoa física
        # Aluguel
        "aluguel_mensal_pct": 0.5,       # aluguel = X% da avaliação por mês
        "vacancia_pct": 8,
        "administracao_pct": 10,
        "ir_aluguel_pct": 15,            # alíquota efetiva estimada (carnê-leão)
        "meses_preparo": 3,              # reforma/desocupação antes do 1º aluguel
        "valorizacao_anual_pct": 4,
        "reajuste_aluguel_pct": 4,
        "horizonte_anos": 10,
        # Comparação
        "taxa_comparacao_pct": 10,       # rendimento líquido da alternativa (CDB, Tesouro...)
        "tir_alvo_pct": 25,              # TIR a.a. que você considera "atrativa"
        # Financiamento (só para imóveis que aceitam)
        "financiar": False,
        "entrada_pct": 20,
        "juros_aa_pct": 11.5,
        "prazo_meses": 360,
        "sistema": "SAC",                # SAC ou PRICE
        "tarifas_financiamento": 3000,   # avaliação, tarifas e registro do contrato
    },
}
