# WorkBroker — instruções para o Claude

Site estático de apoio à rotina do assessor de investimentos, publicado no GitHub Pages (`https://<usuario>.github.io/<repositorio>/`).
Quem usa é assessor, não programador: responda em português simples, mostre o resultado e evite jargão técnico.

## Antes de mexer
- `git fetch` e `git log` antes de editar (pode haver commits recentes).
- Leia a página e o `assets/*.js` correspondentes antes de mudar uma ferramenta; reaproveite o que já existe em `assets/common.js`.
- Depois de mexer em qualquer conta, teste com valores calculados à parte (as calculadoras precisam estar certas).
- Rode `./scripts/versao.sh` antes de cada commit que muda arquivos em `assets/` (atualiza o `?v=` que evita cache velho).

## Estrutura
- Uma página `.html` por ferramenta + `assets/<ferramenta>.js`. Tudo compartilhado fica em `assets/common.js` e `assets/style.css`.
- `common.js`: `MENU` (menu lateral; `paginas` + `<header class="top" data-page="...">` marcam o item ativo), `PAGINAS` (busca e favoritos), `ICON`, `store` (localStorage com chaves `rw_*`), `parseNum`, `brl`, `pct`, `NUM2`, `esc`, `uid`, `toast`, `copyText`, `carregarDados(nome)`, `ligarMensagem(botao, gerarTexto)`, `mensagemCliente(texto)`, `aplicarFold`, `AVISO_SIMULACAO`, `aliquotaIR(dias)`, `taxaEfetiva(idx, taxa, cdi, ipca)`, carteira recomendada (`CARTEIRA_*`).
- Cada página define `const $ = id => document.getElementById(id)`.
- Blocos recolhíveis: `<details class="card fold" data-fold="chave"><summary><h2>…</h2><span class="fold-prev">resumo</span><span class="chev">▾</span></summary>…</details>` (o aberto/fechado fica salvo).
- Cores: laranja `#ff5a00` e roxo `#22105a`; fundo `#efeef4`. Nome do site: WorkBroker, logo "WB".
- Bibliotecas de terceiros ficam no próprio repositório (ex.: `assets/vendor/pdfjs`), nunca por CDN de script.

## Dados automáticos
- `.github/workflows/noticias.yml` roda a cada 15 minutos (e em push de `scripts/**`): os scripts em `scripts/*.py` buscam dados públicos (Banco Central, B3, CVM, Yahoo Finance, InfoMoney, CNN) e publicam os JSON no ramo `dados`.
- O site lê esses JSON por `carregarDados()`, de `https://raw.githubusercontent.com/<usuario>/<repositorio>/dados/` (o endereço sai sozinho do link do site; numa cópia do repositório funciona sem mudar nada). Se falhar, usa `data/`.
- Scripts com atualização diária pulam a rodada se o arquivo tem menos de 20 h; em push rodam com `FORCAR=1`.
- Principais arquivos: `macro.json`, `mercado.json`, `bcb.json` (séries do SGS, Focus, Copom), `radar.json`, `fiis.json`, `radar_mundo.json`, `proventos.json`, `noticias.json`, `semanal.json` (Panorama semanal), `historico.json` (comparação com o passado), `credito.json`, `xp.json`.

## Regras do site (manter em qualquer mudança)
- **Privacidade (LGPD):** o site não pede, não guarda e não envia dados de clientes nem da empresa. Não criar campos de nome, CPF, e-mail, telefone ou conta de cliente. Nada vai para servidor; o que fica salvo é só no navegador (`rw_*`), e a página inicial tem um informativo de privacidade que precisa continuar verdadeiro (atualize-o se mudar algo que ele descreve).
- Upload de arquivo só nas exceções que já existem: foto do assessor no Panorama semanal, arte do Cartão de Natal (página temporária `natal.html`; os nomes digitados não são salvos) e PDF de performance do cliente na Carteira, no Relatório mensal e no Relatório de ações e FIIs (lido no navegador, não guardado).
- Nada com nome, telefone ou WhatsApp pessoal de um assessor específico: o site serve para qualquer assessor (quem usa preenche os próprios dados, guardados só no navegador).
- Não usar nomes nem marcas de corretoras (exceção: a página pública `xp.html`, só com informações públicas, sem logo nem cores da marca).
- Toda calculadora tem o botão "💬 Mensagem para o cliente" (texto editável, Copiar e Abrir no WhatsApp) e um aviso de simulação.
- Material de tributação (DARF, PGBL) leva aviso de responsabilidade: simulação de apoio, não substitui contador; não chamar de "consultoria".
- Preferir blocos recolhíveis a páginas longas; novas seções de um radar entram na página existente.
- Não raspar Investidor10/Status Invest nem APIs não documentadas da TradingView (só os widgets oficiais).
- Convenção das calculadoras: aportes no fim de cada período; IR pela tabela regressiva por aporte; regras de IR de 2026 (comum 15% com isenção de R$ 20 mil só em ações; day trade 20%; FII 20%; DARF 6015; JCP 17,5%).

## Testar
- Servidor local: `python3 -m http.server 8765` e abrir `http://localhost:8765/<pagina>.html` (Playwright com Chrome serve para conferir telas e contas).
- Para testar com dados reais, copie temporariamente os JSON do ramo `dados` para `data/` e apague depois (não suba esses arquivos).
- Confira também a tela de celular (390 px de largura, sem rolagem lateral).
