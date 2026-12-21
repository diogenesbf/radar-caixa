import json
import time
from pathlib import Path
import pandas as pd
from geopy.geocoders import Nominatim

DATA_DIR = Path("data")
INPUT_CSV = DATA_DIR / "imoveis_filtrados.csv"
CACHE_FILE = DATA_DIR / "cache_coordenadas.json"
OUTPUT_HTML = Path("index.html")

# Limite de novas consultas por execução (para não sofrer bloqueio do OpenStreetMap)
MAX_NOVAS_GEOCODIFICACOES = 50


def carregar_cache() -> dict:
    if CACHE_FILE.exists():
        return json.loads(CACHE_FILE.read_text(encoding="utf-8"))
    return {}


def salvar_cache(cache: dict) -> None:
    CACHE_FILE.write_text(json.dumps(cache, ensure_ascii=False, indent=2), encoding="utf-8")


def geocodificar(df: pd.DataFrame) -> pd.DataFrame:
    cache = carregar_cache()
    geolocator = Nominatim(user_agent="radar_caixa_diogenes")
    novas = 0
    lats, lngs = [], []

    for _, row in df.iterrows():
        imovel_id = str(row["N° do imóvel"]).strip()
        if imovel_id in cache:
            lats.append(cache[imovel_id]["lat"])
            lngs.append(cache[imovel_id]["lng"])
            continue

        if novas >= MAX_NOVAS_GEOCODIFICACOES:
            lats.append(None)
            lngs.append(None)
            continue

        end_completo = f"{row['Endereço']}, {row['Bairro']}, {row['Cidade']}, {row['UF']}, Brasil"
        end_bairro = f"{row['Bairro']}, {row['Cidade']}, {row['UF']}, Brasil"

        try:
            loc = geolocator.geocode(end_completo, timeout=5)
            if not loc:
                time.sleep(1.1)
                loc = geolocator.geocode(end_bairro, timeout=5)

            if loc:
                cache[imovel_id] = {"lat": loc.latitude, "lng": loc.longitude}
                lats.append(loc.latitude)
                lngs.append(loc.longitude)
            else:
                cache[imovel_id] = {"lat": None, "lng": None}
                lats.append(None)
                lngs.append(None)
        except Exception:
            lats.append(None)
            lngs.append(None)

        novas += 1
        print(f"  Geocodificado ({novas}/{MAX_NOVAS_GEOCODIFICACOES}): {row['Cidade']} - {row['Bairro']}")
        time.sleep(1.1)

    salvar_cache(cache)
    df["lat"] = lats
    df["lng"] = lngs
    return df


def gerar_html(df: pd.DataFrame) -> None:
    cols = [
        "N° do imóvel", "UF", "Cidade", "Bairro", "Endereço",
        "Preço", "preco_num", "Valor de avaliação", "desconto_num",
        "Financiamento", "tipo_imovel", "Modalidade de venda",
        "Link de acesso", "lat", "lng"
    ]
    registros = df[cols].where(pd.notna(df[cols]), None).to_dict(orient="records")
    dados_json = json.dumps(registros, ensure_ascii=False)

    html = f"""<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Radar de Imóveis Caixa (SP & PB)</title>
  <link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css" />
  <style>
    body {{ font-family: system-ui, -apple-system, sans-serif; margin: 0; background: #f4f6f8; color: #1f2937; }}
    header {{ background: #005ca9; color: white; padding: 14px 24px; display: flex; justify-content: space-between; align-items: center; }}
    .filters {{ display: flex; gap: 10px; padding: 12px 24px; background: white; border-bottom: 1px solid #e5e7eb; flex-wrap: wrap; }}
    select, input {{ padding: 7px 10px; border: 1px solid #d1d5db; border-radius: 6px; font-size: 13px; }}
    #map {{ height: 420px; width: 100%; border-bottom: 2px solid #e5e7eb; }}
    .table-wrap {{ padding: 16px 24px; overflow-x: auto; }}
    table {{ width: 100%; border-collapse: collapse; background: white; border-radius: 8px; overflow: hidden; box-shadow: 0 1px 3px rgba(0,0,0,0.08); }}
    th, td {{ padding: 10px 12px; text-align: left; border-bottom: 1px solid #e5e7eb; font-size: 13px; }}
    th {{ background: #f9fafb; font-weight: 600; }}
    .badge {{ background: #dcfce7; color: #166534; padding: 3px 8px; border-radius: 12px; font-weight: 600; }}
    a.btn {{ color: #005ca9; font-weight: 600; text-decoration: none; }}
  </style>
</head>
<body>
  <header>
    <h2 style="margin:0; font-size: 18px;">Radar de Oportunidades Caixa — SP & PB</h2>
    <span id="contador">0 imóveis</span>
  </header>

  <div class="filters">
    <select id="filtroUF"><option value="">Todos os Estados</option><option value="SP">SP</option><option value="PB">PB</option></select>
    <select id="filtroMod"><option value="">Todas as Modalidades</option><option value="Venda Direta Online">Venda Direta Online</option><option value="Venda Online">Venda Online</option><option value="Licitação Aberta">Licitação Aberta</option></select>
    <select id="filtroFin"><option value="">Financiamento (Todos)</option><option value="Sim">Aceita Financiamento</option><option value="Não">Somente à Vista</option></select>
    <input type="number" id="filtroDesc" placeholder="Desc. mín. (%)" value="30" style="width:120px;" />
    <input type="text" id="filtroBusca" placeholder="Buscar bairro ou cidade..." style="width:220px;" />
  </div>

  <div id="map"></div>

  <div class="table-wrap">
    <table>
      <thead>
        <tr>
          <th>UF</th><th>Cidade / Bairro</th><th>Tipo</th><th>Preço</th>
          <th>Avaliação</th><th>Desconto</th><th>Modalidade</th><th>Financ.</th><th>Ação</th>
        </tr>
      </thead>
      <tbody id="tbody"></tbody>
    </table>
  </div>

  <script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>
  <script>
    const DADOS = {dados_json};
    const map = L.map('map').setView([-19.0, -42.0], 5);
    L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{{z}}/{{y}}/{{x}}', {{
        attribution: 'Tiles &copy; Esri',
        maxZoom: 19
    }}).addTo(map);
    const markersLayer = L.layerGroup().addTo(map);

    function render() {{
      const uf = document.getElementById('filtroUF').value;
      const mod = document.getElementById('filtroMod').value;
      const fin = document.getElementById('filtroFin').value;
      const desc = parseFloat(document.getElementById('filtroDesc').value) || 0;
      const busca = document.getElementById('filtroBusca').value.toLowerCase();

      const filtrados = DADOS.filter(d => {{
        if (uf && d.UF !== uf) return false;
        if (mod && d["Modalidade de venda"] !== mod) return false;
        if (fin && d.Financiamento !== fin) return false;
        if ((d.desconto_num || 0) < desc) return false;
        if (busca && !(d.Cidade + " " + d.Bairro + " " + d.Endereço).toLowerCase().includes(busca)) return false;
        return true;
      }});

      document.getElementById('contador').textContent = `${{filtrados.length}} imóveis exibidos`;
      markersLayer.clearLayers();
      const tbody = document.getElementById('tbody');
      tbody.innerHTML = '';

      const pontos = [];
      filtrados.forEach(d => {{
        if (d.lat && d.lng) {{
          pontos.push([d.lat, d.lng]);
          L.circleMarker([d.lat, d.lng], {{
            radius: 7,
            color: d.desconto_num >= 40 ? '#15803d' : '#005ca9',
            fillOpacity: 0.75
          }})
          .bindPopup(`<b>${{d.Cidade}} - ${{d.Bairro}}</b><br>${{d.tipo_imovel}} | R$ ${{d["Preço"]}} (${{d.desconto_num}}% off)<br><a href="${{d["Link de acesso"]}}" target="_blank">Abrir na Caixa</a>`)
          .addTo(markersLayer);
        }}

        const tr = document.createElement('tr');
        tr.innerHTML = `
          <td>${{d.UF}}</td>
          <td><b>${{d.Cidade}}</b><br><small>${{d.Bairro}}</small></td>
          <td>${{d.tipo_imovel}}</td>
          <td>R$ ${{d["Preço"]}}</td>
          <td>R$ ${{d["Valor de avaliação"]}}</td>
          <td><span class="badge">-${{Number(d.desconto_num || 0).toFixed(1)}}%</span></td>
          <td>${{d["Modalidade de venda"]}}</td>
          <td>${{d.Financiamento}}</td>
          <td><a class="btn" href="${{d["Link de acesso"]}}" target="_blank">Ver imóvel</a></td>
        `;
        tbody.appendChild(tr);
      }});

      if (pontos.length > 0) {{
        map.fitBounds(pontos, {{ padding: [30, 30], maxZoom: 12 }});
      }}
    }}

    ['filtroUF', 'filtroMod', 'filtroFin', 'filtroDesc', 'filtroBusca'].forEach(id => {{
      document.getElementById(id).addEventListener('input', render);
    }});
    render();
  </script>
</body>
</html>"""

    OUTPUT_HTML.write_text(html, encoding="utf-8")
    print(f"\nDashboard gerado com sucesso em: {OUTPUT_HTML} ({len(registros)} imóveis)")


if __name__ == "__main__":
    df = pd.read_csv(INPUT_CSV, sep=";", encoding="utf-8-sig")
    df_geo = geocodificar(df)
    gerar_html(df_geo)