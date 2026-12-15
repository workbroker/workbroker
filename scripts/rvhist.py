"""Histórico de ações, FIIs e ETFs da B3 para o Relatório de ações e FIIs (rv-relatorio.html) -> rvhist.json.
Uma vez por dia (ou no push com FORCAR). Para cada papel (Yahoo, range=1y, interval=1wk, events=div):
- r: retorno semanal em pontos-base (1/100 de %), com proventos reinvestidos (adjclose), alinhado às semanas do Ibovespa;
- a12: retorno total em 12 meses (%), p: último preço;
- d: proventos por ação pagos (data ex) em cada mês dos últimos 12 meses {aaaa-mm: R$};
- c: consenso dos analistas no Yahoo Finance (só ações com cobertura): k = recomendação média, n = analistas, alvo = preço-alvo médio.
O navegador calcula beta, volatilidade e índice de Sharpe da carteira com esses retornos."""
import json, os, sys, urllib.request, urllib.parse, http.cookiejar
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone

DATA_DIR = os.environ.get("DATA_DIR", os.path.join(os.path.dirname(__file__), "..", "data"))
SAIDA = os.path.join(DATA_DIR, "rvhist.json")
UA = {"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36"}


def log(*a):
    print("[rvhist]", *a, file=sys.stderr, flush=True)


def get(url, timeout=30):
    return urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=timeout).read()


def ler(nome):
    try:
        with open(os.path.join(DATA_DIR, nome), encoding="utf-8") as f:
            return json.load(f)
    except Exception:
        return {}


def universo():
    tks = set()
    r = ler("radar.json")
    for k in ("acoes", "outras", "fiis"):
        for x in r.get(k) or []:
            if x.get("tk"):
                tks.add(x["tk"])
    tks.update((ler("fiis.json").get("f") or {}).keys())
    for x in ler("radar_mundo.json").get("b3etf") or []:
        if x.get("tk"):
            tks.add(x["tk"])
    return sorted(t for t in tks if t and t.isalnum())


def semanal(sym):
    j = json.loads(get(f"https://query1.finance.yahoo.com/v8/finance/chart/{urllib.parse.quote(sym)}?range=1y&interval=1wk&events=div"))
    r = j["chart"]["result"][0]
    off = r["meta"].get("gmtoffset") or 0
    dia = lambda x: datetime.fromtimestamp(x + off + 43200, timezone.utc).date().isoformat()
    ts = r.get("timestamp") or []
    ind = r.get("indicators") or {}
    adj = (ind.get("adjclose") or [{}])[0].get("adjclose") or []
    cl = (ind.get("quote") or [{}])[0].get("close") or []
    serie = [(dia(x), a) for x, a in zip(ts, adj) if a]
    divs = {}
    for ev in ((r.get("events") or {}).get("dividends") or {}).values():
        m = dia(ev["date"])[:7]
        divs[m] = round(divs.get(m, 0) + float(ev.get("amount") or 0), 6)
    preco = r["meta"].get("regularMarketPrice") or next((c for c in reversed(cl) if c), None)
    return serie, divs, preco


_OP = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar()))


def yget(url, timeout=25):
    return _OP.open(urllib.request.Request(url, headers=UA), timeout=timeout).read()


def consenso(tks):
    """Consenso dos analistas (quoteSummary/financialData com cookie + crumb). Devolve {tk: {k, m, n, alvo, alto, baixo}}."""
    try:
        yget("https://fc.yahoo.com/")
    except Exception:
        pass  # responde 404, mas grava o cookie
    crumb = yget("https://query2.finance.yahoo.com/v1/test/getcrumb").decode().strip()

    def um(tk):
        try:
            j = json.loads(yget(f"https://query2.finance.yahoo.com/v10/finance/quoteSummary/{tk}.SA?modules=financialData&crumb={urllib.parse.quote(crumb)}"))
            f = j["quoteSummary"]["result"][0].get("financialData") or {}
            v = lambda k: (f.get(k) or {}).get("raw") if isinstance(f.get(k), dict) else f.get(k)
            n = v("numberOfAnalystOpinions") or 0
            k = f.get("recommendationKey")
            if n >= 1 and k and k != "none":
                return tk, {"k": k, "m": round(v("recommendationMean") or 0, 2), "n": int(n), "alvo": v("targetMeanPrice"),
                            "alto": v("targetHighPrice"), "baixo": v("targetLowPrice")}
        except Exception:
            pass
        return tk, None
    out = {}
    with ThreadPoolExecutor(6) as ex:
        for tk, c in ex.map(um, tks):
            if c:
                out[tk] = c
    return out


def ano_ibov(serie):
    """Variação do Ibovespa no ano: último fechamento ÷ último fechamento do ano anterior (barras semanais)."""
    ano = datetime.now(timezone.utc).strftime("%Y")
    antes = [v for d, v in serie if d[:4] < ano]
    return round((serie[-1][1] / antes[-1] - 1) * 100, 2) if antes else None


def main():
    ant = ler("rvhist.json")
    try:
        idade = (datetime.now(timezone.utc) - datetime.fromisoformat(ant["atualizado"])).total_seconds() / 3600
        if idade < 20 and not os.environ.get("FORCAR"):
            log("atualizado há", round(idade, 1), "h; pulando")
            return
    except Exception:
        pass
    # semana de cada barra = segunda-feira. O Yahoo às vezes manda, além da barra da semana, uma barra com o preço
    # de hoje na mesma semana: fica uma só por semana, com o último preço.
    def chave(d):
        x = datetime.fromisoformat(d)
        return (x.toordinal() - x.weekday())

    def por_semana(serie):
        m = {}
        for d, v in serie:
            m[chave(d)] = (d, v)
        return [m[k] for k in sorted(m)]
    ibov, _, _ = semanal("^BVSP")
    ibov = por_semana(ibov)
    semanas = [d for d, _ in ibov]
    idx = {chave(d): i for i, d in enumerate(semanas)}

    def rets(serie):
        v = [None] * len(semanas)
        for d, a in serie:
            i = idx.get(chave(d))
            if i is not None:
                v[i] = a
        out = [None]
        for i in range(1, len(v)):
            out.append(round((v[i] / v[i - 1] - 1) * 10000) if v[i] and v[i - 1] else None)
        return out

    tks = universo()
    log("papéis:", len(tks))

    def um(tk):
        try:
            return tk, semanal(tk + ".SA")
        except Exception as e:
            return tk, e

    S, falhas = {}, 0
    mes_atual = datetime.now(timezone.utc).strftime("%Y-%m")
    with ThreadPoolExecutor(8) as ex:
        for tk, res in ex.map(um, tks):
            if isinstance(res, Exception) or len(res[0]) < 20:
                falhas += 1
                if tk in (ant.get("s") or {}):
                    S[tk] = ant["s"][tk]
                continue
            serie, divs, preco = res
            serie = por_semana(serie)
            S[tk] = {"r": rets(serie), "a12": round((serie[-1][1] / serie[0][1] - 1) * 100, 2), "p": round(preco, 2) if preco else None,
                     "d": {m: v for m, v in sorted(divs.items()) if m < mes_atual}}
    log("ok:", len(S), "falhas:", falhas)
    # consenso só para ações (FIIs e ETFs quase não têm cobertura)
    r = ler("radar.json")
    acoes = sorted({x["tk"] for k in ("acoes", "outras") for x in (r.get(k) or []) if x.get("tk") in S})
    try:
        C = consenso(acoes)
    except Exception as e:
        log("consenso falhou:", e)
        C = {tk: v["c"] for tk, v in (ant.get("s") or {}).items() if v.get("c")}
    for tk, c in C.items():
        if tk in S:
            S[tk]["c"] = c
    log("consenso:", len(C), "de", len(acoes))
    if len(S) < 100:
        log("poucos papéis; mantendo o arquivo anterior")
        return
    os.makedirs(DATA_DIR, exist_ok=True)
    with open(SAIDA, "w", encoding="utf-8") as f:
        json.dump({"atualizado": datetime.now(timezone.utc).isoformat(timespec="seconds"), "semanas": semanas,
                   "ibov": {"r": rets(ibov), "a12": round((ibov[-1][1] / ibov[0][1] - 1) * 100, 2), "ano": ano_ibov(ibov)}, "s": S},
                  f, ensure_ascii=False, separators=(",", ":"))


if __name__ == "__main__":
    main()
