# WorkBroker

Ferramentas gratuitas de apoio à rotina do assessor de investimentos, num site estático publicado no GitHub Pages. Os dados de mercado se atualizam sozinhos (GitHub Actions) e nada do que é digitado sai do navegador.

## O que tem
- **Radar:** ações (com calendário de resultados e proventos), FIIs, ETFs, renda fixa (emissores em atenção), internacional e XP Inc.
- **Banco Central:** Copom, Boletim Focus e indicadores com temperatura.
- **Calculadoras:** valor futuro e presente, gross-up, conversão de taxas, HP 12C, comparador de investimentos (com LTBX11, fundos com come-cotas e comparação com o passado), troca de ativos (deságio e ágio), juros recebidos, juros compostos, saldo parado.
- **Renda variável:** boleta de ações.
- **Tributação:** emissão de DARF de bolsa (PDF) e PGBL (economia no IR).
- **Carteira e rebalanceamento**, **Relatório mensal** e **Panorama semanal** (PDF, imagem para WhatsApp e textos prontos).
- **Mercado:** mercado agora, bolsas do mundo e notícias.

## Tenha o seu próprio site igual a este
1. Crie uma conta grátis no GitHub.
2. Abra https://github.com/workbroker/workbroker/fork, **desmarque "Copy the main branch only"** e clique em **Create fork**.
3. Na sua cópia, aba **Actions** → **I understand my workflows, go ahead and enable them** → workflow **Atualizar dados do site** → **Enable workflow** (se aparecer) → **Run workflow**.
4. **Settings → Pages** → Source **Deploy from a branch**, Branch **main**, pasta **/ (root)** → **Save**.
5. Em alguns minutos o site está em `https://SEU-USUARIO.github.io/workbroker/`.

Para mudar ou criar ferramentas, abra o Claude com o seu repositório: as regras do projeto estão em `CLAUDE.md`.

## Privacidade
O site é estático: não tem login, banco de dados nem formulário que envie dados. Nada de clientes é pedido ou guardado; preferências e dados do próprio assessor ficam só no navegador de quem usa.

## Terceiros
- [PDF.js](https://mozilla.github.io/pdf.js/) (Apache 2.0) em `assets/vendor/pdfjs`.
- Fontes Newsreader e DM Sans (SIL Open Font License) em `assets/fonts`.
- Widgets da TradingView; bandeiras do flagcdn.
