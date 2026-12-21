"""OPCIONAL — o site da Caixa costuma bloquear download automático (CAPTCHA/Radware).
O fluxo normal é baixar os CSVs manualmente em
https://venda-imoveis.caixa.gov.br/sistema/download-lista.asp e salvar em data/
(nomes como "Lista_imoveis_SP (5).csv" são aceitos; o mais recente é usado).
Se quiser tentar mesmo assim, rode a partir da raiz do projeto: python src/opcional/download_caixa.py
"""
from pathlib import Path
import requests

ESTADOS = ["SP", "PB"]
DATA_DIR = Path("data")
DATA_DIR.mkdir(exist_ok=True)

HEADERS = {
    "User-Agent": (
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
        "AppleWebKit/537.36 (KHTML, like Gecko) "
        "Chrome/124.0.0.0 Safari/537.36"
    ),
    "Referer": "https://venda-imoveis.caixa.gov.br/sistema/download-lista.asp",
}


def baixar_csv(uf: str) -> Path:
    url = f"https://venda-imoveis.caixa.gov.br/listaweb/Lista_imoveis_{uf}.csv"
    print(f"Baixando {uf} de {url} ...")

    resp = requests.get(url, headers=HEADERS, timeout=30)
    resp.raise_for_status()

    destino = DATA_DIR / f"Lista_imoveis_{uf}.csv"
    destino.write_bytes(resp.content)
    print(f"  OK -> salvo em {destino} ({len(resp.content):,} bytes)")
    return destino


if __name__ == "__main__":
    for uf in ESTADOS:
        try:
            baixar_csv(uf)
        except Exception as e:
            print(f"  ERRO ao baixar {uf}: {e}")