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
}
