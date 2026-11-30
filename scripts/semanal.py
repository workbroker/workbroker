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


def arquivo_wordpress(desde):
    """Manchetes dos últimos dias pela API pública do WordPress do InfoMoney (título, data e resumo da matéria).
    Se a API não responder, o arquivo segue só com o que vem de noticias.json."""
    out = []
    for pg in range(1, 9):
        url = ("https://www.infomoney.com.br/wp-json/wp/v2/posts?per_page=100&page=%d&after=%s&_fields=link,title,date_gmt,excerpt"
               % (pg, urllib.parse.quote(desde[:19])))
        try:
            lote = json.loads(get(url))
        except Exception as e:
            if pg == 1:
                log("wp-json indisponível:", e)
            break
        if not isinstance(lote, list) or not lote:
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
            break
    log("wp-json:", len(out))
    return out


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
    for n in arquivo_wordpress(limite):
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
