"""OPCIONAL — o site da Caixa costuma bloquear download automático (CAPTCHA/Radware).
O fluxo normal é baixar os CSVs manualmente em
https://venda-imoveis.caixa.gov.br/sistema/download-lista.asp e salvar em data/
(nomes como "Lista_imoveis_SP (5).csv" são aceitos; o mais recente é usado).
Se quiser tentar mesmo assim, rode a partir da raiz do projeto: python src/opcional/download_caixa_pw.py
"""
from pathlib import Path
from playwright.sync_api import sync_playwright

ESTADOS = ["SP", "PB"]
DATA_DIR = Path("data")
DATA_DIR.mkdir(exist_ok=True)

URL_LISTA = "https://venda-imoveis.caixa.gov.br/sistema/download-lista.asp"


def main():
    with sync_playwright() as p:
        # headless=False abre o navegador visível para driblar bloqueios e permitir resolver CAPTCHA se aparecer
        browser = p.chromium.launch(headless=False)
        context = browser.new_context(accept_downloads=True)
        page = context.new_page()

        print(f"Acessando {URL_LISTA} ...")
        page.goto(URL_LISTA, wait_until="domcontentloaded", timeout=60000)

        # Se aparecer CAPTCHA do Radware, resolve na janela aberta e aperta Enter aqui no CMD
        if "captcha" in page.title().lower() or "radware" in page.title().lower():
            input("CAPTCHA detectado! Resolva no navegador e aperte ENTER aqui no CMD para continuar...")

        for uf in ESTADOS:
            url_csv = f"https://venda-imoveis.caixa.gov.br/listaweb/Lista_imoveis_{uf}.csv"
            print(f"\nBaixando {uf} ...")

            # Tenta baixar via contexto autenticado do próprio navegador
            resp = page.request.get(url_csv, headers={"Referer": URL_LISTA}, timeout=60000)
            conteudo = resp.body()

            # Valida se veio CSV real ou HTML de bloqueio
            inicio = conteudo[:200].decode("latin1", errors="ignore").lower()
            if "<html" in inicio or "<head" in inicio or "captcha" in inicio:
                print(f"  AVISO: {uf} ainda retornou HTML/CAPTCHA. Tentando download direto pela página...")
                with page.expect_download(timeout=30000) as download_info:
                    page.evaluate(f"window.location.href = '{url_csv}'")
                download = download_info.value
                destino = DATA_DIR / f"Lista_imoveis_{uf}.csv"
                download.save_as(destino)
                print(f"  OK (download) -> salvo em {destino}")
            else:
                destino = DATA_DIR / f"Lista_imoveis_{uf}.csv"
                destino.write_bytes(conteudo)
                print(f"  OK -> salvo em {destino} ({len(conteudo):,} bytes)")

        browser.close()


if __name__ == "__main__":
    main()