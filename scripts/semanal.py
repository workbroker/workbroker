"""Dados do Panorama Semanal (panorama.html). Roda a cada rodada do Actions e grava semanal.json:
- hist: fechamentos diários dos últimos 3 meses (Yahoo) de Ibovespa, dólar, S&P 500, Nasdaq e Brent,
  para a tabela "Como fecharam os mercados" (dia e semana) e os gráficos;
- noticias: arquivo das manchetes do InfoMoney dos últimos 9 dias (lidas de noticias.json, que só guarda as mais
  recentes), com o resumo de cada matéria (descrição da própria página, buscada uma vez por link)."""
import json, os, re, sys, html, urllib.request, urllib.parse
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone, timedelta

DATA_DIR = os.environ.get("DATA_DIR", os.path.join(os.path.dirname(__file__), "..", "data"))
SAIDA = os.path.join(DATA_DIR, "semanal.json")
NOTICIAS = os.path.join(DATA_DIR, "noticias.json")
UA = {"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36"}
ATIVOS = {"ibov": "^BVSP", "dolar": "BRL=X", "spx": "^GSPC", "nasdaq": "^IXIC", "brent": "BZ=F"}
DIAS_ARQUIVO = 9
NOVOS_POR_RODADA = 45


def log(*a):
    print("[semanal]", *a, file=sys.stderr, flush=True)


def get(url, timeout=25):
    return urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=timeout).read()


def historico(sym):
    j = json.loads(get(f"https://query1.finance.yahoo.com/v8/finance/chart/{urllib.parse.quote(sym)}?range=3mo&interval=1d"))
    r = j["chart"]["result"][0]
    off = r["meta"].get("gmtoffset") or 0
    ts = r.get("timestamp") or []
    cl = (r.get("indicators", {}).get("quote") or [{}])[0].get("close") or []
    out = {}
    for x, c in zip(ts, cl):
        if c:
            out[datetime.fromtimestamp(x + off, timezone.utc).date().isoformat()] = round(c, 4)
    # o último preço do dia (pregão em andamento) vem no meta
    m = r["meta"]
    if m.get("regularMarketPrice") and m.get("regularMarketTime"):
        out[datetime.fromtimestamp(m["regularMarketTime"] + off, timezone.utc).date().isoformat()] = round(m["regularMarketPrice"], 4)
    return sorted(out.items())


def historico_fx_fechamento(sym):
    """Câmbio: o candle diário do Yahoo para BRL=X não bate com o fechamento do dólar comercial no Brasil.
    Usa barras de 1 hora e pega, em cada dia útil, a última cotação até 17h de Brasília (fechamento do mercado à vista)."""
    j = json.loads(get(f"https://query1.finance.yahoo.com/v8/finance/chart/{urllib.parse.quote(sym)}?range=3mo&interval=60m"))
    r = j["chart"]["result"][0]
    ts = r.get("timestamp") or []
    cl = (r.get("indicators", {}).get("quote") or [{}])[0].get("close") or []
    out = {}
    for x, c in zip(ts, cl):
        if not c:
            continue
        brt = datetime.fromtimestamp(x, timezone.utc) - timedelta(hours=3)
        if brt.weekday() < 5 and brt.hour < 17:
            out[brt.date().isoformat()] = round(c, 4)   # a última barra antes das 17h fica por último
    return sorted(out.items())


DI_CONTRATO = "DI1F31"   # juros futuros de janeiro de 2031, pedido do usuário para o Panorama


def di_futuro_hoje():
    """Taxa do DI futuro na B3. Grava no dia de hoje só durante/depois do pregão (a partir das 9h de Brasília, dias úteis):
    antes disso a B3 ainda mostra o último negócio do dia anterior."""
    agora = datetime.now(timezone.utc) - timedelta(hours=3)
    if agora.weekday() >= 5 or agora.hour < 9:
        return None
    j = json.loads(get(f"https://cotacao.b3.com.br/mds/api/v1/instrumentQuotation/{DI_CONTRATO}", 30))
    q = ((j.get("Trad") or [{}])[0].get("scty") or {}).get("SctyQtn") or {}
    taxa = q.get("curPrc")
    return (agora.date().isoformat(), round(taxa, 3)) if taxa else None


def resumo_da_materia(link):
    """Descrição curta publicada pelo próprio site na página da matéria (meta description)."""
    try:
        h = get(link, timeout=20).decode("utf-8", "ignore")
        for pad in (r'<meta[^>]+property=["\']og:description["\'][^>]+content=["\']([^"\']+)',
                    r'<meta[^>]+name=["\']description["\'][^>]+content=["\']([^"\']+)',
                    r'<meta[^>]+content=["\']([^"\']+)["\'][^>]+(?:property|name)=["\'](?:og:)?description'):
            m = re.search(pad, h, re.I)
            if m:
                return html.unescape(re.sub(r"\s+", " ", m.group(1))).strip()[:400]
    except Exception as e:
        log("resumo", link[-60:], e)
    return None


CATS = {"mercados": "Mercados", "economia": "Economia", "politica": "Política", "mundo": "Mundo", "business": "Business",
        "onde-investir": "Onde investir", "minhas-financas": "Minhas finanças"}


def categoria_do_link(link):
    m = re.match(r"https?://[^/]+/([^/]+)/", link or "")
    return CATS.get(m.group(1)) if m else None


def limpar(t):
    return html.unescape(re.sub(r"\s+", " ", re.sub(r"<[^>]+>", " ", t or ""))).strip()


def arquivo_wordpress(desde, max_pg=15):
    """Manchetes dos últimos dias pela API pública do WordPress do InfoMoney (título, data e resumo da matéria).
    Se a API não responder, o arquivo segue só com o que vem de noticias.json."""
    out, completo = [], False
    for pg in range(1, max_pg + 1):
        url = ("https://www.infomoney.com.br/wp-json/wp/v2/posts?per_page=100&page=%d&after=%s&_fields=link,title,date_gmt,excerpt"
               % (pg, urllib.parse.quote(desde[:19])))
        try:
            lote = json.loads(get(url))
        except Exception as e:
            log("wp-json página", pg, e)
            break
        if not isinstance(lote, list) or not lote:
            completo = True
            break
        for p in lote:
            cat = categoria_do_link(p.get("link"))
            if not cat:
                continue
            res = limpar((p.get("excerpt") or {}).get("rendered"))
            out.append({"titulo": limpar((p.get("title") or {}).get("rendered")), "link": p["link"],
                        "data": (p.get("date_gmt") or "")[:19] + "+00:00", "categoria": cat,
                        "resumo": res[:400] or None})
        if len(lote) < 100:
            completo = True
            break
    log("wp-json:", len(out), "completo" if completo else "parcial", "desde", desde[:16])
    return out, completo


def main():
    try:
        with open(SAIDA, encoding="utf-8") as f:
            ant = json.load(f)
    except Exception:
        ant = {}
    out = {"atualizado": datetime.now(timezone.utc).isoformat(timespec="seconds"), "hist": {}, "noticias": []}
    # 1) cotações
    def seguro(sym):
        try:
            if sym == "BRL=X":
                try:
                    h = historico_fx_fechamento(sym)
                    if len(h) > 20:
                        return h
                except Exception as e:
                    log("fx 60m", e)
            return historico(sym)
        except Exception as e:
            return e
    with ThreadPoolExecutor(5) as ex:
        res = dict(zip(ATIVOS, ex.map(seguro, ATIVOS.values())))
    for k, v in res.items():
        if isinstance(v, Exception) or not v:
            log("hist", k, v)
            v = (ant.get("hist") or {}).get(k, [])
        out["hist"][k] = v
    # 1b) DI futuro: a B3 não dá histórico; o arquivo vai se formando a cada rodada (últimos 120 dias)
    di = dict((ant.get("hist") or {}).get("di1f31") or [])
    try:
        hoje = di_futuro_hoje()
        if hoje:
            di[hoje[0]] = hoje[1]
    except Exception as e:
        log("di", e)
    lim_di = (datetime.now(timezone.utc) - timedelta(days=120)).date().isoformat()
    out["hist"]["di1f31"] = sorted((d, v) for d, v in di.items() if d >= lim_di)
    # 2) arquivo de notícias da semana
    limite = (datetime.now(timezone.utc) - timedelta(days=DIAS_ARQUIVO)).isoformat()
    arquivo = {n["link"]: n for n in ant.get("noticias", []) if (n.get("data") or "") >= limite}
    try:
        with open(NOTICIAS, encoding="utf-8") as f:
            nj = json.load(f)
        for chave, lista in (nj.get("fontes") or {}).items():
            for n in lista:
                if not n.get("link") or (n.get("data") or "") < limite:
                    continue
                atual = arquivo.get(n["link"], {})
                arquivo[n["link"]] = {**n, "resumo": atual.get("resumo"), "tentou": atual.get("tentou", 0)}
    except Exception as e:
        log("noticias.json", e)
    # a primeira rodada busca os 9 dias; depois, só os 2 últimos (o resto já está no arquivo)
    wp_desde = ant.get("wp_desde")
    incremental = bool(wp_desde and wp_desde <= (datetime.now(timezone.utc) - timedelta(days=DIAS_ARQUIVO - 1)).isoformat())
    desde = (datetime.now(timezone.utc) - timedelta(days=2)).isoformat() if incremental else limite
    lista_wp, completo = arquivo_wordpress(desde)
    out["wp_desde"] = wp_desde if incremental else (limite if completo else None)
    for n in lista_wp:
        atual = arquivo.get(n["link"], {})
        if n["titulo"]:
            arquivo[n["link"]] = {**atual, **n, "resumo": n.get("resumo") or atual.get("resumo"), "tentou": atual.get("tentou", 0)}
    for n in arquivo.values():
        n["categoria"] = categoria_do_link(n.get("link")) or n.get("categoria")
    faltam = [n for n in arquivo.values() if not n.get("resumo") and n.get("tentou", 0) < 2 and n.get("categoria") != "Live"]
    faltam.sort(key=lambda n: n.get("data") or "", reverse=True)
    faltam = faltam[:NOVOS_POR_RODADA]
    if faltam:
        with ThreadPoolExecutor(6) as ex:
            for n, r in zip(faltam, ex.map(lambda n: resumo_da_materia(n["link"]), faltam)):
                n["tentou"] = n.get("tentou", 0) + 1
                if r:
                    n["resumo"] = r
    out["noticias"] = sorted(arquivo.values(), key=lambda n: n.get("data") or "", reverse=True)
    log("hist:", {k: len(v) for k, v in out["hist"].items()}, "noticias:", len(out["noticias"]),
        "com resumo:", sum(1 for n in out["noticias"] if n.get("resumo")), "buscados agora:", len(faltam))
    os.makedirs(DATA_DIR, exist_ok=True)
    with open(SAIDA, "w", encoding="utf-8") as f:
        json.dump(out, f, ensure_ascii=False, separators=(",", ":"))


if __name__ == "__main__":
    main()
