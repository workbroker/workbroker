"""Histórico mensal para o "Comparar com o passado" do comparador -> historico.json (uma vez por dia, ou no push com FORCAR).
Cada série é a variação % de cada mês (aaaa-mm), desde 2006:
- cdi (SGS 4391), ipca (SGS 433), poupanca (SGS 25 até abr/2012 e 195 depois: rentabilidade de quem aplicou no dia 1º);
- ibov (^BVSP), spx e nasdaq em reais (^GSPC e ^IXIC do Yahoo multiplicados pelo dólar PTAX de fim de mês, SGS 3696) e também em dólar;
- ifix (estatísticas históricas da B3; se não responder, o ETF XFIX11 no Yahoo, desde 2020).
IPCA + 4% é calculado no navegador a partir do IPCA."""
import json, os, sys, base64, urllib.request, urllib.parse
from datetime import datetime, timezone, timedelta

DATA_DIR = os.environ.get("DATA_DIR", os.path.join(os.path.dirname(__file__), "..", "data"))
SAIDA = os.path.join(DATA_DIR, "historico.json")
UA = {"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36",
      "Accept": "application/json,*/*"}
HOJE = datetime.now(timezone(timedelta(hours=-3)))
INICIO = 2006


def log(*a):
    print("[historico]", *a, file=sys.stderr, flush=True)


def get(url, timeout=60):
    return urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=timeout).read()


def sgs(cod, ini, fim):
    """A API do SGS limita séries diárias a 10 anos por consulta: busca em blocos."""
    out = []
    a = ini
    while a <= fim:
        b = min(a + 9, fim)
        url = (f"https://api.bcb.gov.br/dados/serie/bcdata.sgs.{cod}/dados?formato=json"
               f"&dataInicial=01/01/{a}&dataFinal=31/12/{b}")
        for x in json.loads(get(url)):
            if x.get("valor") not in (None, ""):
                d = x["data"]
                out.append((f"{d[6:10]}-{d[3:5]}-{d[0:2]}", float(x["valor"])))
        a = b + 1
    return out


def mes_atual_incompleto(serie):
    """Tira o mês corrente (ainda em formação)."""
    cur = HOJE.strftime("%Y-%m")
    return [p for p in serie if p[0] < cur]


def yahoo_mensal(sym):
    # com range=max o Yahoo troca para barras trimestrais em séries longas (S&P 500 desde 1927): usar período explícito
    p1 = int(datetime(INICIO - 1, 11, 1, tzinfo=timezone.utc).timestamp())
    p2 = int(datetime.now(timezone.utc).timestamp())
    j = json.loads(get(f"https://query1.finance.yahoo.com/v8/finance/chart/{urllib.parse.quote(sym)}?period1={p1}&period2={p2}&interval=1mo"))
    r = j["chart"]["result"][0]
    off = r["meta"].get("gmtoffset") or 0
    ts = r.get("timestamp") or []
    q = (r.get("indicators", {}).get("adjclose") or [{}])[0].get("adjclose") or \
        (r.get("indicators", {}).get("quote") or [{}])[0].get("close") or []
    fech = {}
    for x, c in zip(ts, q):
        if c:
            # +12h: perto da mudança de horário de verão nos EUA a barra de 1º/11 cai em 31/10 se usar só o fuso atual
            fech[datetime.fromtimestamp(x + off + 43200, timezone.utc).strftime("%Y-%m")] = c
    return fech   # aaaa-mm -> último preço do mês


def variacoes(fech):
    ks = sorted(fech)
    return [(k, round((fech[k] / fech[a] - 1) * 100, 4)) for a, k in zip(ks, ks[1:]) if fech[a]]


def ifix_b3():
    """Estatísticas históricas da B3: fechamento diário do IFIX por ano (tabela dia x mês)."""
    fech = {}
    for ano in range(2011, HOJE.year + 1):
        par = base64.b64encode(json.dumps({"index": "IFIX", "language": "pt-br", "year": str(ano)}).encode()).decode()
        j = json.loads(get(f"https://sistemaswebb3-listados.b3.com.br/indexStatisticsProxy/IndexCall/GetPortfolioDay/{par}", 40))
        ult = {}
        for lin in j.get("results") or []:
            dia = int(lin.get("day") or 0)
            for m in range(1, 13):
                v = lin.get(f"rateValue{m}")
                if v not in (None, "", "-"):
                    v = float(str(v).replace(".", "").replace(",", "."))
                    if dia >= ult.get(m, (0, 0))[0]:
                        ult[m] = (dia, v)
        for m, (_, v) in ult.items():
            fech[f"{ano}-{m:02d}"] = v
    return fech


def main():
    try:
        with open(SAIDA, encoding="utf-8") as f:
            ant = json.load(f)
        idade = (datetime.now(timezone.utc) - datetime.fromisoformat(ant["atualizado"])).total_seconds() / 3600
        if idade < 20 and not os.environ.get("FORCAR"):
            log("atualizado há", round(idade, 1), "h; pulando")
            return
    except Exception:
        ant = {}
    S, fontes = {}, {}

    def tenta(nome, f):
        try:
            S[nome] = mes_atual_incompleto(f())
            log(nome, len(S[nome]), S[nome][:1], S[nome][-1:])
        except Exception as e:
            log("falhou", nome, repr(e)[:160])
            S[nome] = (ant.get("series") or {}).get(nome, [])

    tenta("cdi", lambda: [(d[:7], v) for d, v in sgs(4391, INICIO, HOJE.year)])
    tenta("ipca", lambda: [(d[:7], v) for d, v in sgs(433, INICIO, HOJE.year)])

    def poup():
        m = {}
        for cod, a, b in ((25, INICIO, 2012), (195, 2012, HOJE.year)):
            for d, v in sgs(cod, a, b):
                if d.endswith("-01") and ((cod == 25 and d < "2012-05-04") or (cod == 195 and d >= "2012-05-04")):
                    m[d[:7]] = v
        return sorted(m.items())
    tenta("poupanca", poup)

    usd = {}
    try:   # dólar de fim de mês do Banco Central (PTAX venda, SGS 3696)
        usd = {d[:7]: v for d, v in sgs(3696, INICIO - 1, HOJE.year)}
    except Exception as e:
        log("dólar BC", e)
        try:
            usd = yahoo_mensal("BRL=X")
        except Exception as e2:
            log("dólar Yahoo", e2)
    tenta("ibov", lambda: variacoes(yahoo_mensal("^BVSP")))
    for nome, sym in (("spx", "^GSPC"), ("nasdaq", "^IXIC")):
        def em_reais(sym=sym):
            f = yahoo_mensal(sym)
            return variacoes({k: v * usd[k] for k, v in f.items() if k in usd and k >= f"{INICIO - 1}-12"})
        tenta(nome, em_reais)
        tenta(nome + "_usd", lambda sym=sym: variacoes({k: v for k, v in yahoo_mensal(sym).items() if k >= f"{INICIO - 1}-12"}))

    def ifix():
        try:
            f = ifix_b3()
            if len(f) > 24:
                fontes["ifix"] = "B3"
                return variacoes(f)
        except Exception as e:
            log("ifix B3", repr(e)[:160])
        fontes["ifix"] = "XFIX11 (ETF que replica o IFIX)"
        return variacoes(yahoo_mensal("XFIX11.SA"))
    tenta("ifix", ifix)
    log("fontes", fontes)
    S = {k: [p for p in v if p[0] >= f"{INICIO}-01"] for k, v in S.items()}
    os.makedirs(DATA_DIR, exist_ok=True)
    with open(SAIDA, "w", encoding="utf-8") as f:
        json.dump({"atualizado": datetime.now(timezone.utc).isoformat(timespec="seconds"), "fontes": fontes, "series": S},
                  f, ensure_ascii=False, separators=(",", ":"))


if __name__ == "__main__":
    main()
