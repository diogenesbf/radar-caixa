MANDATE = {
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
            "VALINHOS" 
        ],
        "PB": [
            "JOAO PESSOA",
            "CABEDELO",
            "CONDE",
        ],
    },
    # Mude para True se quiser apenas imóveis que aceitam financiamento
    "somente_financiamento": False,
}