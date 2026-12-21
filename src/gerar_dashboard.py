"""Gera o index.html (dashboard com mapa + filtros) a partir das listas da Caixa.

Geocodificação em níveis, para que TODO imóvel apareça no mapa:
  1. cidade   -> sempre (1 consulta por cidade)
  2. endereço -> rua + número, só para o pré-filtro "geo_detalhada" + mandate (ou todos, com --todos-enderecos)
  3. bairro   -> quando não há/não se achou a rua; 1 consulta compartilhada pelo bairro todo.
                 Se o bairro não existe no OpenStreetMap, tenta o nome simplificado e depois a
                 rua de um imóvel dele (sem número) como ponto aproximado
Cada imóvel usa o nível mais preciso disponível. O cache (data/cache_geocode.json) é por
consulta, então as execuções seguintes continuam de onde pararam.

Uso:
    python src/gerar_dashboard.py                 # geocodifica por até 20 min e gera o HTML
    python src/gerar_dashboard.py --minutos 0     # sem limite de tempo (geocodifica tudo)
    python src/gerar_dashboard.py --todos-enderecos  # rua exata também para fora do mandate
    python src/gerar_dashboard.py --sem-geo       # só regenera o HTML com o cache atual
    python src/gerar_dashboard.py --refazer-falhas  # tenta de novo consultas que falharam
"""
import argparse
import json
import re
import time
import unicodedata
from pathlib import Path

import pandas as pd
from geopy.distance import distance
from geopy.geocoders import Nominatim

from filtrar_imoveis import ESTADOS, ROOT, DATA_DIR, carregar_todos, data_geracao
from mandates import MANDATE

CACHE_FILE = DATA_DIR / "cache_geocode.json"
V1_DIR = Path(__file__).resolve().parent / "v1"   # checkpoint (tag git v1)
V2_DIR = Path(__file__).resolve().parent / "v2"   # versão atual
OUTPUT_HTML = ROOT / "index.html"

INTERVALO_NOMINATIM = 1.1  # política do OpenStreetMap: no máximo 1 requisição por segundo
RAIO_MAX_KM = {"SAO PAULO": 50}  # distância máxima aceita entre o resultado e o centro da cidade
RAIO_PADRAO_KM = 30

NOME_ESTADO = {
    "AC": "Acre", "AL": "Alagoas", "AP": "Amapá", "AM": "Amazonas", "BA": "Bahia",
    "CE": "Ceará", "DF": "Distrito Federal", "ES": "Espírito Santo", "GO": "Goiás",
    "MA": "Maranhão", "MT": "Mato Grosso", "MS": "Mato Grosso do Sul", "MG": "Minas Gerais",
    "PA": "Pará", "PB": "Paraíba", "PR": "Paraná", "PE": "Pernambuco", "PI": "Piauí",
    "RJ": "Rio de Janeiro", "RN": "Rio Grande do Norte", "RS": "Rio Grande do Sul",
    "RO": "Rondônia", "RR": "Roraima", "SC": "Santa Catarina", "SP": "São Paulo",
    "SE": "Sergipe", "TO": "Tocantins",
}


# ---------------------------------------------------------------- chaves / limpeza

def _norm(s: str) -> str:
    s = unicodedata.normalize("NFKD", str(s)).encode("ascii", "ignore").decode()
    return re.sub(r"\s+", " ", s).strip().upper()


def limpar_endereco(end: str):
    """'RUA X, N. 67, Apto 13, BL 4' -> ('RUA X', '67'). Descarta apto/bloco/lote etc."""
    partes = [p.strip() for p in str(end).split(",")]
    rua = partes[0] if partes else ""
    numero = ""
    for p in partes[1:]:
        m = re.match(r"^N[º°.]?\s*(\d+)", p, flags=re.IGNORECASE)
        if m:
            numero = m.group(1)
            break
    return rua, numero


def chave_cidade(uf, cidade):
    return f"cidade|{uf}|{_norm(cidade)}"


def chave_bairro(uf, cidade, bairro):
    return f"bairro|{uf}|{_norm(cidade)}|{_norm(bairro)}"


def chave_bairro_alt(uf, cidade, bairro):
    """2ª tentativa do bairro: nome simplificado ou a rua de um imóvel dele."""
    return f"bairro2|{uf}|{_norm(cidade)}|{_norm(bairro)}"


ABREVIACOES = {
    "LOT": "LOTEAMENTO", "JD": "JARDIM", "JDIM": "JARDIM", "VL": "VILA", "PQ": "PARQUE", "PRQ": "PARQUE",
    "CJ": "CONJUNTO", "CONJ": "CONJUNTO", "HAB": "HABITACIONAL", "RES": "RESIDENCIAL", "RESID": "RESIDENCIAL",
    "STA": "SANTA", "STO": "SANTO", "CH": "CHACARA", "CHAC": "CHACARA", "N SRA": "NOSSA SENHORA",
}
PREFIXOS = r"^(CONJUNTO HABITACIONAL|CONJUNTO RESIDENCIAL|CONJUNTO|LOTEAMENTO SOCIAL|LOTEAMENTO|RESIDENCIAL|CONDOMINIO|PARQUE RESIDENCIAL|JARDIM RESIDENCIAL)\s+"


def variantes_bairro(bairro: str) -> list:
    """'LOT SOL NASCENTE II (X)' -> ['LOTEAMENTO SOL NASCENTE', 'SOL NASCENTE']"""
    b = _norm(re.sub(r"\(.*?(\)|$)", " ", str(bairro)))  # remove "(...)", inclusive cortado
    b = " " + " ".join(w.rstrip(".") for w in b.split()) + " "
    for abrev, completo in ABREVIACOES.items():
        b = b.replace(f" {abrev} ", f" {completo} ")
    b = re.sub(r"\s+(I{1,3}|IV|V|\d+)\s*$", "", b).strip()
    out = [b, re.sub(PREFIXOS, "", b).strip()]
    return [v for v in dict.fromkeys(out) if v and v != _norm(bairro) and len(v) > 3]


def chave_endereco(uf, cidade, end):
    rua, numero = limpar_endereco(end)
    if not rua:
        return None
    return f"end|{uf}|{_norm(cidade)}|{_norm(rua)}|{numero}"


# ---------------------------------------------------------------- geocoder

class Geocoder:
    def __init__(self, cache: dict, limite_segundos: float, refazer_falhas: bool):
        self.geo = Nominatim(user_agent="radar_caixa_diogenes", timeout=15)
        self.cache = cache
        self.fim = time.time() + limite_segundos if limite_segundos > 0 else float("inf")
        self.refazer_falhas = refazer_falhas
        self.ultima = 0.0
        self.consultas = 0
        self.esgotado = False

    def _consultar(self, query):
        espera = INTERVALO_NOMINATIM - (time.time() - self.ultima)
        if espera > 0:
            time.sleep(espera)
        for tentativa in range(3):
            try:
                self.ultima = time.time()
                return self.geo.geocode(query, country_codes="br", exactly_one=True)
            except Exception as e:  # timeout / 429 / rede
                print(f"    erro ({e.__class__.__name__}), tentando de novo...")
                time.sleep(5 * (tentativa + 1))
        raise RuntimeError("Nominatim indisponível")

    def precisa(self, chave) -> bool:
        if chave not in self.cache:
            return True
        return self.refazer_falhas and self.cache[chave] is None

    def resolver(self, chave, query, centro=None, raio_km=RAIO_PADRAO_KM):
        """Consulta (se ainda não estiver em cache) e guarda [lat, lng] ou None.
        `query` pode ser uma lista de alternativas, tentadas em ordem até uma dar certo."""
        if not self.precisa(chave):
            return self.cache[chave]
        resultado = None
        for q in (query if isinstance(query, list) else [query]):
            if time.time() > self.fim:
                self.esgotado = True
                return None  # não grava no cache: tenta de novo na próxima execução
            loc = self._consultar(q)
            self.consultas += 1
            if loc:
                ponto = (round(loc.latitude, 6), round(loc.longitude, 6))
                # longe demais = cidade homônima / erro; colado no centro = Nominatim só achou a cidade
                if centro is None or 0.05 < distance(ponto, centro).km <= raio_km:
                    resultado = list(ponto)
                    break
        self.cache[chave] = resultado
        if self.consultas % 25 == 0:
            salvar_cache(self.cache)
        return resultado


def carregar_cache() -> dict:
    if CACHE_FILE.exists():
        return json.loads(CACHE_FILE.read_text(encoding="utf-8"))
    return {}


def salvar_cache(cache: dict) -> None:
    CACHE_FILE.write_text(json.dumps(cache, ensure_ascii=False, indent=0), encoding="utf-8")


def geocodificar(df: pd.DataFrame, minutos: float, refazer_falhas: bool, consultar: bool = True,
                 todos_enderecos: bool = False) -> pd.DataFrame:
    cache = carregar_cache()
    g = Geocoder(cache, minutos * 60, refazer_falhas)

    # Prioridade: imóveis de interesse primeiro, depois maiores descontos
    ordem = df.sort_values(["interesse", "geo_detalhada", "desconto_num"], ascending=[False, False, False])

    if consultar:
        try:
            cidades = ordem[["UF", "Cidade"]].drop_duplicates()
            pend = [r for r in cidades.itertuples() if g.precisa(chave_cidade(r.UF, r.Cidade))]
            print(f"[1/3] Cidades: {len(cidades)} ({len(pend)} a consultar)")
            for i, r in enumerate(pend, 1):
                estado = NOME_ESTADO.get(r.UF, r.UF)
                p = g.resolver(chave_cidade(r.UF, r.Cidade),
                               {"city": r.Cidade, "state": estado, "country": "Brasil"})
                print(f"    {i}/{len(pend)} {r.Cidade}/{r.UF}: {'ok' if p else 'não encontrada'}")

            def centro(uf, cidade):
                return cache.get(chave_cidade(uf, cidade))

            def raio(cidade):
                return RAIO_MAX_KM.get(_norm(cidade), RAIO_PADRAO_KM)

            # Só os imóveis do pré-filtro (mandate + "geo_detalhada" do mandates.py) ou todos, com
            # --todos-enderecos: tenta a rua; o bairro só se a rua falhar. Os demais ficam na cidade.
            def tarefas(r):
                """Consultas que ainda faltam para este imóvel: (endereço ou None, bairro ou None)."""
                if not (r.geo_detalhada or todos_enderecos):
                    return None, None
                ke = chave_endereco(r.UF, r.Cidade, r.Endereço)
                kb = chave_bairro(r.UF, r.Cidade, r.Bairro) if isinstance(r.Bairro, str) and r.Bairro else None
                if ke and not g.precisa(ke) and cache[ke]:
                    return None, None  # rua já resolvida, bairro dispensável
                kb_pend = kb and (g.precisa(kb) or (cache[kb] is None and
                                  g.precisa(chave_bairro_alt(r.UF, r.Cidade, r.Bairro))))
                return (ke if ke and g.precisa(ke) else None), (kb if kb_pend else None)

            pendentes = [r for r in ordem.itertuples() if centro(r.UF, r.Cidade) and any(tarefas(r))]
            print(f"[2/3] Imóveis com rua/bairro a consultar: {len(pendentes)}"
                  f" ({'todos os imóveis' if todos_enderecos else 'pré-filtro geo_detalhada + mandate'})")
            ok = {"endereco": 0, "bairro": 0, "falha": 0}
            for i, r in enumerate(pendentes, 1):
                c, rk = centro(r.UF, r.Cidade), raio(r.Cidade)
                estado = NOME_ESTADO.get(r.UF, r.UF)
                ke, kb = tarefas(r)
                if not (ke or kb):  # resolvido por outro imóvel do mesmo bairro/rua
                    continue
                p = None
                if ke:
                    rua, num = limpar_endereco(r.Endereço)
                    q = {"street": f"{num} {rua}".strip(), "city": r.Cidade, "state": estado, "country": "Brasil"}
                    p = g.resolver(ke, q, c, rk)
                    if p:
                        ok["endereco"] += 1
                if not p and kb:
                    if g.precisa(kb):
                        p = g.resolver(kb, f"{r.Bairro}, {r.Cidade}, {estado}, Brasil", c, rk)
                    if not p and not g.esgotado:
                        # 2ª tentativa: nome simplificado ("LOT X II" -> "Loteamento X") e, por fim,
                        # a rua deste imóvel (sem número) como ponto aproximado do bairro
                        rua, _ = limpar_endereco(r.Endereço)
                        alternativas = [f"{v}, {r.Cidade}, {estado}, Brasil" for v in variantes_bairro(r.Bairro)]
                        if rua:
                            alternativas.append({"street": rua, "city": r.Cidade, "state": estado, "country": "Brasil"})
                        p = g.resolver(chave_bairro_alt(r.UF, r.Cidade, r.Bairro), alternativas, c, rk) if alternativas else None
                    ok["bairro" if p else "falha"] += 1
                if g.esgotado:
                    print(f"    Tempo limite atingido; faltaram {len(pendentes) - i + 1} imóveis "
                          f"(rode de novo para continuar).")
                    break
                if i % 25 == 0 or i == len(pendentes):
                    print(f"    {i}/{len(pendentes)} imóveis | rua ok: {ok['endereco']} | "
                          f"bairro ok: {ok['bairro']} | sem resultado: {ok['falha']} | consultas: {g.consultas}")
        except KeyboardInterrupt:
            print("\nInterrompido — salvando o cache e gerando o HTML com o que já foi obtido.")
        finally:
            salvar_cache(cache)

    # Atribui a cada imóvel o nível mais preciso disponível
    lats, lngs, precisoes = [], [], []
    for r in df.itertuples():
        for nivel, k in (("endereco", chave_endereco(r.UF, r.Cidade, r.Endereço)),
                         ("bairro", chave_bairro(r.UF, r.Cidade, r.Bairro)),
                         ("bairro", chave_bairro_alt(r.UF, r.Cidade, r.Bairro)),
                         ("cidade", chave_cidade(r.UF, r.Cidade))):
            p = cache.get(k) if k else None
            if p:
                lats.append(p[0]); lngs.append(p[1]); precisoes.append(nivel)
                break
        else:
            lats.append(None); lngs.append(None); precisoes.append("")
    df = df.copy()
    df["lat"], df["lng"], df["precisao"] = lats, lngs, precisoes
    print("[3/3] Precisão no mapa:", df["precisao"].replace("", "sem coordenada").value_counts().to_dict())
    return df


# ---------------------------------------------------------------- HTML

def _limpo(v):
    if v is None or (isinstance(v, float) and pd.isna(v)):
        return None
    if isinstance(v, float) and v.is_integer():
        return int(v)
    return v


def gerar_html(df: pd.DataFrame) -> None:
    campos = {
        "id": "N° do imóvel", "uf": "UF", "cid": "Cidade", "bai": "Bairro", "end": "Endereço",
        "tipo": "tipo_imovel", "preco": "preco_num", "aval": "avaliacao_num", "desc": "desconto_num",
        "fin": "Financiamento", "mod": "Modalidade de venda", "qto": "quartos", "vag": "vagas",
        "apriv": "area_privativa", "aterr": "area_terreno", "m2": "preco_m2",
        "lat": "lat", "lng": "lng", "prec": "precisao", "int": "interesse",
        "descr": "Descrição", "link": "Link de acesso",
    }
    registros = []
    for row in df[list(campos.values())].itertuples(index=False):
        d = {k: _limpo(v) for k, v in zip(campos.keys(), row)}
        d["fin"] = str(d["fin"]).lower() == "sim"
        d["int"] = bool(d["int"])
        d["bai"] = d["bai"] if d["bai"] and d["bai"] != "nan" else ""
        registros.append(d)

    meta = {
        "geradoEm": time.strftime("%d/%m/%Y %H:%M"),
        "listas": {uf: data_geracao(uf) for uf in ESTADOS},
        "mandate": MANDATE,
    }
    # "</" escapado para o JSON não fechar a tag <script> por acidente
    dados_json = json.dumps(registros, ensure_ascii=False, separators=(",", ":")).replace("</", "<\\/")
    meta_json = json.dumps(meta, ensure_ascii=False).replace("</", "<\\/")

    def montar(template: Path, js: str, saida: Path, css: str = "") -> None:
        html = (template.read_text(encoding="utf-8")
                .replace("/*__CSS__*/", css)
                .replace("/*__DADOS__*/[]", dados_json)
                .replace("/*__META__*/{}", meta_json)
                .replace("/*__JS__*/", js))
        saida.parent.mkdir(parents=True, exist_ok=True)
        saida.write_text(html, encoding="utf-8")
        print(f"Gerado: {saida.relative_to(ROOT)} ({saida.stat().st_size / 1e6:.1f} MB)")

    print(f"\n{len(registros)} imóveis no dashboard")
    # v2 (atual): JS dividido em módulos, concatenados em ordem alfabética
    js_v2 = "\n\n".join(f"// ===== {p.name}\n" + p.read_text(encoding="utf-8").replace("</script", "<\\/script")
                        for p in sorted((V2_DIR / "js").glob("*.js")))
    montar(V2_DIR / "template.html", js_v2, OUTPUT_HTML, (V2_DIR / "estilo.css").read_text(encoding="utf-8"))
    # v1 (checkpoint): versão anterior, mantida com os mesmos dados
    montar(V1_DIR / "template_dashboard.html", (V1_DIR / "viabilidade.js").read_text(encoding="utf-8"),
           ROOT / "v1" / "index.html")


if __name__ == "__main__":
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--minutos", type=float, default=20,
                    help="tempo máximo de geocodificação nesta execução (0 = sem limite)")
    ap.add_argument("--sem-geo", action="store_true", help="não consulta o Nominatim, usa só o cache")
    ap.add_argument("--todos-enderecos", action="store_true",
                    help="rua/bairro para todos os imóveis (padrão: só o pré-filtro geo_detalhada + mandate)")
    ap.add_argument("--refazer-falhas", action="store_true", help="consulta de novo o que falhou antes")
    args = ap.parse_args()

    df = carregar_todos()
    print(f"{len(df)} imóveis carregados ({int(df['interesse'].sum())} no mandate, "
          f"{int(df['geo_detalhada'].sum())} com localização detalhada)")
    df = geocodificar(df, args.minutos, args.refazer_falhas, consultar=not args.sem_geo,
                      todos_enderecos=args.todos_enderecos)
    gerar_html(df)
