from pathlib import Path
import pandas as pd
from mandates import MANDATE

DATA_DIR = Path("data")
ESTADOS = ["SP", "PB"]


def parse_brl(val) -> float:
    if pd.isna(val):
        return 0.0
    s = str(val).strip().replace(".", "").replace(",", ".")
    try:
        return float(s)
    except ValueError:
        return 0.0


def carregar_estado(uf: str) -> pd.DataFrame:
    caminho = DATA_DIR / f"Lista_imoveis_{uf}.csv"
    df = pd.read_csv(caminho, sep=";", skiprows=2, encoding="latin1")
    df.columns = [c.strip() for c in df.columns]

    for col in df.select_dtypes(include="object").columns:
        df[col] = df[col].astype(str).str.strip()

    return df


def aplicar_mandates(df: pd.DataFrame) -> pd.DataFrame:
    df = df.dropna(subset=["N° do imóvel"]).copy()
    df["preco_num"] = df["Preço"].apply(parse_brl)
    df["avaliacao_num"] = df["Valor de avaliação"].apply(parse_brl)
    df["desconto_num"] = pd.to_numeric(df["Desconto"], errors="coerce").fillna(0.0)
    df["tipo_imovel"] = df["Descrição"].apply(lambda x: str(x).split(",")[0].strip())

    # Filtro por estado + cidades
    mask_cidade = pd.Series(False, index=df.index)
    for uf, cidades in MANDATE["cidades_interesse"].items():
        if cidades:
            mask_cidade |= (df["UF"] == uf) & (df["Cidade"].isin(cidades))
        else:
            mask_cidade |= df["UF"] == uf

    df_filt = df[
        mask_cidade
        & (df["preco_num"] >= MANDATE["preco_min"])
        & (df["preco_num"] <= MANDATE["preco_max"])
        & (df["desconto_num"] >= MANDATE["desconto_min"])
        & (df["Modalidade de venda"].isin(MANDATE["modalidades"]))
    ].copy()

    if MANDATE["somente_financiamento"]:
        df_filt = df_filt[df_filt["Financiamento"].str.lower() == "sim"]

    return df_filt.sort_values(by="desconto_num", ascending=False)


if __name__ == "__main__":
    dfs = [carregar_estado(uf) for uf in ESTADOS]
    df_total = pd.concat(dfs, ignore_index=True)
    df_filtrado = aplicar_mandates(df_total)

    print(f"Total bruto (SP + PB): {len(df_total)} imóveis")
    print(f"Total após mandates:   {len(df_filtrado)} imóveis\n")

    print("Contagem por UF e Cidade:")
    print(df_filtrado.groupby(["UF", "Cidade"]).size().to_string())

    print("\nTop 5 maiores descontos:")
    cols = ["UF", "Cidade", "Bairro", "tipo_imovel", "Preço", "desconto_num", "Modalidade de venda"]
    print(df_filtrado[cols].head(5).to_string(index=False))

    # Salva uma base filtrada para o próximo passo
    saida = DATA_DIR / "imoveis_filtrados.csv"
    df_filtrado.to_csv(saida, index=False, sep=";", encoding="utf-8-sig")
    print(f"\nBase filtrada salva em: {saida}")