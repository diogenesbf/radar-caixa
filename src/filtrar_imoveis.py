"""Carrega as listas da Caixa (o CSV mais recente de cada UF em data/), limpa e enriquece os dados.

Não descarta imóveis: todos vão para o dashboard, e o MANDATE (mandates.py) só marca
quais são "de interesse" e define os valores padrão dos filtros na página.

Uso isolado (gera data/imoveis_filtrados.csv com os imóveis de interesse):
    python src/filtrar_imoveis.py
"""
import re
from pathlib import Path

import pandas as pd

from mandates import MANDATE

ROOT = Path(__file__).resolve().parent.parent
DATA_DIR = ROOT / "data"
ESTADOS = MANDATE.get("estados", ["SP", "PB"])


def parse_brl(val) -> float:
    """'133.170,23' -> 133170.23"""
    if pd.isna(val):
        return 0.0
    s = str(val).strip().replace(".", "").replace(",", ".")
    try:
        return float(s)
    except ValueError:
        return 0.0


def _num(regex: str, texto: str):
    m = re.search(regex, texto, flags=re.IGNORECASE)
    if not m:
        return None
    try:
        return float(m.group(1))
    except ValueError:
        return None


def parse_descricao(desc: str) -> dict:
    """'Casa, 116.12 de área total, 116.12 de área privativa, 224.29 de área do terreno, 2 qto(s), ...'"""
    desc = str(desc or "")
    area_total = _num(r"([\d.]+)\s*de área total", desc)
    area_priv = _num(r"([\d.]+)\s*de área privativa", desc)
    area_terreno = _num(r"([\d.]+)\s*de área do terreno", desc)
    quartos = _num(r"(\d+)\s*qto", desc)
    vagas = _num(r"(\d+)\s*vaga", desc)
    return {
        "tipo_imovel": desc.split(",")[0].strip() or "Outros",
        "area_total": area_total or None,
        "area_privativa": area_priv or None,
        "area_terreno": area_terreno or None,
        "quartos": int(quartos) if quartos is not None else 0,
        "vagas": int(vagas) if vagas is not None else 0,
    }


def _data_do_arquivo(caminho: Path) -> str:
    """Data de geração que a Caixa escreve no cabeçalho ('Data de geração:;18/12/2026')."""
    with open(caminho, encoding="latin1") as f:
        cabecalho = "".join(f.readline() for _ in range(3))
    m = re.search(r"(\d{2})/(\d{2})/(\d{4})", cabecalho)
    return f"{m.group(1)}/{m.group(2)}/{m.group(3)}" if m else ""


def arquivo_mais_recente(uf: str) -> Path:
    """Escolhe o CSV mais recente da UF em data/, aceitando nomes como
    'Lista_imoveis_SP.csv' ou 'Lista_imoveis_SP (5).csv' (cópias do navegador).
    Critério: data de geração do cabeçalho; empate -> data de modificação do arquivo."""
    candidatos = [c for c in DATA_DIR.glob(f"Lista_imoveis_{uf}*.csv")
                  if re.fullmatch(rf"Lista_imoveis_{uf}(\s*\(\d+\))?\.csv", c.name, flags=re.IGNORECASE)]
    if not candidatos:
        raise FileNotFoundError(
            f"Nenhum CSV de {uf} em {DATA_DIR}. Baixe em "
            "https://venda-imoveis.caixa.gov.br/sistema/download-lista.asp e salve na pasta data/.")

    def chave(c: Path):
        d = _data_do_arquivo(c)
        data_iso = f"{d[6:]}{d[3:5]}{d[:2]}" if d else ""
        return (data_iso, c.stat().st_mtime)

    return max(candidatos, key=chave)


def data_geracao(uf: str) -> str:
    return _data_do_arquivo(arquivo_mais_recente(uf))


def carregar_estado(uf: str) -> pd.DataFrame:
    caminho = arquivo_mais_recente(uf)
    print(f"  {uf}: {caminho.name} (gerado em {_data_do_arquivo(caminho) or '?'})")
    df = pd.read_csv(caminho, sep=";", skiprows=2, encoding="latin1", dtype=str)
    df.columns = [c.strip() for c in df.columns]
    df = df.apply(lambda s: s.str.strip())
    return df.dropna(subset=["N° do imóvel"])


def enriquecer(df: pd.DataFrame) -> pd.DataFrame:
    df = df.copy()
    df["preco_num"] = df["Preço"].apply(parse_brl)
    df["avaliacao_num"] = df["Valor de avaliação"].apply(parse_brl)
    df["desconto_num"] = pd.to_numeric(df["Desconto"], errors="coerce").fillna(0.0)
    extras = df["Descrição"].apply(parse_descricao).apply(pd.Series)
    df = pd.concat([df, extras], axis=1)
    area_ref = df["area_privativa"].fillna(df["area_total"])
    df["preco_m2"] = (df["preco_num"] / area_ref).where(area_ref > 0).round(0)
    df["interesse"] = marcar_interesse(df)
    df["geo_detalhada"] = marcar_geo_detalhada(df)
    return df


def cidades_de_interesse(df: pd.DataFrame) -> pd.Series:
    mask_cidade = pd.Series(False, index=df.index)
    for uf, cidades in MANDATE["cidades_interesse"].items():
        if cidades:
            mask_cidade |= (df["UF"] == uf) & (df["Cidade"].isin(cidades))
        else:
            mask_cidade |= df["UF"] == uf
    return mask_cidade


def marcar_geo_detalhada(df: pd.DataFrame) -> pd.Series:
    """Imóveis que merecem localização por rua/bairro: mandate + pré-filtro 'geo_detalhada'."""
    cfg = MANDATE.get("geo_detalhada", {})
    mask = df["desconto_num"] >= cfg.get("desconto_min", 0)
    if cfg.get("modalidades"):
        mask &= df["Modalidade de venda"].isin(cfg["modalidades"])
    if cfg.get("somente_cidades_interesse", True):
        mask &= cidades_de_interesse(df)
    return mask | df["interesse"]


def marcar_interesse(df: pd.DataFrame) -> pd.Series:
    mask = (
        cidades_de_interesse(df)
        & (df["preco_num"] >= MANDATE["preco_min"])
        & (df["preco_num"] <= MANDATE["preco_max"])
        & (df["desconto_num"] >= MANDATE["desconto_min"])
        & (df["Modalidade de venda"].isin(MANDATE["modalidades"]))
    )
    if MANDATE["somente_financiamento"]:
        mask &= df["Financiamento"].str.lower() == "sim"
    return mask


def carregar_todos() -> pd.DataFrame:
    dfs = [carregar_estado(uf) for uf in ESTADOS]
    return enriquecer(pd.concat(dfs, ignore_index=True))


if __name__ == "__main__":
    df_total = carregar_todos()
    df_filtrado = df_total[df_total["interesse"]].sort_values(by="desconto_num", ascending=False)

    print(f"Total bruto ({' + '.join(ESTADOS)}): {len(df_total)} imóveis")
    print(f"Total após mandates:   {len(df_filtrado)} imóveis\n")

    print("Contagem por UF e Cidade:")
    print(df_filtrado.groupby(["UF", "Cidade"]).size().to_string())

    print("\nTop 5 maiores descontos:")
    cols = ["UF", "Cidade", "Bairro", "tipo_imovel", "Preço", "desconto_num", "Modalidade de venda"]
    print(df_filtrado[cols].head(5).to_string(index=False))

    saida = DATA_DIR / "imoveis_filtrados.csv"
    df_filtrado.to_csv(saida, index=False, sep=";", encoding="utf-8-sig")
    print(f"\nBase filtrada salva em: {saida}")
