# Painel de Analytics estilo "Link in Bio"

> Preparado em 10/12/2026. O painel de analytics do Secret Ly agora tem o
> visual do print "Link in Bio Analytics" enviado pelo dex — cards coloridos,
> gráfico de linha, Top Links com nome, donut de origens e barras de
> dispositivos — usando **só os dados que já existiam** em
> `presell_analytics_events`. Nada de novo é coletado.

## O que foi implementado

### Backend (`server/presell/analytics.ts`, sem migration)

- **Dispositivos:** `summarizeUserAgent` agora separa **tablet** de mobile
  (iPad, "tablet"/Kindle, e Android sem "mobile" no UA). O campo
  `userAgent` é `varchar(32)`, então "tablet" cabe — nenhuma migration foi
  necessária. **Eventos antigos continuam "mobile"**: o UA bruto era
  descartado na gravação, então não há como reclassificá-los depois.
- **Origens de tráfego:** nova `classifyTrafficSource(event)` deriva a
  categoria só de UTM (`source`) e da origem do referrer:
  **social** (instagram, tiktok, x, facebook, youtube, whatsapp, telegram,
  linkedin), **search** (google, bing, duckduckgo, yahoo, ecosia),
  **direct** (sem UTM e sem referrer) e **other** (o resto).
  `getAnalyticsSummary` retorna `trafficSources: [{key, events, percent}]`
  e `devices: [{key, events, percent}]` — o **percent é sobre o total de
  eventos do período (views + cliques)**, documentado no tipo.
- **Top Links unificado:** `topLinks: [{elementId, label, type, clicks,
  clickRate}]` junta topButtons + topSocials + topHighlights, ordenado por
  cliques (desempate por nome), e resolve o **nome a partir da config
  publicada** (ou do rascunho, se ainda não publicou): título do botão,
  label da rede social, título do destaque. Sem nome na config, mostra o
  `elementId` como antes.
- **CTR:** `clickRate` (cliques / views, 0..1) agora também vem no topo do
  resumo, não só por variante de A/B.
- **Dashboard geral:** `getAnalyticsOverview` agora retorna `clickRate`
  total e `topLinks` agregado por nome + tipo entre todas as páginas do
  dono (a taxa usa as views totais do período).

### Frontend (`client/src/components/presell/AnalyticsPanel.tsx`, sem biblioteca de gráficos)

- **PageAnalytics (detalhe da página, no editor):**
  - Cards coloridos no topo, como no print: **Total de Views** (azul),
    **Total de Cliques** (roxo), **Taxa de Clique — CTR** (verde-água) e,
    no lugar de "Top Location", **Top Origem** (a UTM/referrer com mais
    eventos — ver abaixo por que não há país).
  - **Desempenho de cliques:** gráfico de linha em SVG com duas séries
    (views em azul, cliques em roxo) a partir de `daily`, com grade, eixo
    de datas e legenda.
  - **Top Links:** lista com nome, tipo (Botão / Rede social / Destaque),
    cliques, taxa e barra proporcional.
  - **Origens de tráfego:** donut em SVG (Redes sociais / Direto / Busca /
    Outros) com legenda, eventos e % e total no centro.
  - **Dispositivos:** barras horizontais (Mobile / Desktop / Tablet /
    Robôs / Desconhecido) com eventos e %.
  - Mantidos: Top botões / redes / destaques (agora mostrando o nome, não
    só o id), teste A/B, tabela de origem (UTM) e evolução diária em tabela.
  - Textos em pt-BR.
- **AnalyticsOverview (dashboard geral):** mesmos cards de antes (views,
  cliques, CTR, leads) + **Top Links de todas as páginas** + a tabela por
  página que já existia. O visual novo (gráfico, donut, dispositivos)
  ficou concentrado no detalhe da página.
- **Estilos** em `client/src/index.css` (cards coloridos, grade de
  gráficos, donut, barras, Top Links; responsivo: 2 colunas no mobile).

## O que ficou igual ao print — e o que NÃO foi implementado

| No print | No Secret Ly |
|---|---|
| Total Views / Total Clicks / CTR | Igual (cards coloridos) |
| Click Performance (linha, 2 séries) | Igual (SVG, views + cliques) |
| Top Links (nome + cliques) | Igual (nome resolvido da config) |
| Traffic Sources (donut) | Igual, com as 4 categorias do projeto |
| Audience Insights (países + dispositivos) | **Só dispositivos** |
| Top Location / Top Countries | **Não implementado — de propósito** |

**Por que não há país/localização:** o projeto, por desenho de
privacidade (ver o comentário no topo de `analytics.ts`), **não coleta IP,
fingerprint, cookie de rastreamento nem identificador de visitante**. Sem
IP não há geolocalização — e inventar país a partir de UTM/referrer seria
falso. O painel deixa isso explícito, no lugar do "Top Location":
*"Localização não coletada por privacidade: sem IP, não há país ou cidade
— a origem acima é a UTM/referrer com mais eventos, não um lugar."*
O card "Top Origem" usa a origem com mais eventos (ex.: instagram), que é
o dado mais próximo que existe de verdade.

## Como ver o painel

1. Entre no painel com seu login (`/login`).
2. **Dashboard geral:** na página inicial, seção **Analytics** — cards do
   período (7 ou 30 dias), Top Links de todas as páginas e tabela por página.
3. **Detalhe de uma página:** abra o editor da página e role até
   **Analytics desta página** — cards, gráfico de linha, Top Links, donut
   de origens e dispositivos, A/B, origem e evolução diária.

Enquanto a página não receber visitas, tudo aparece zerado — é normal:
os números só começam a aparecer depois que alguém abre o link público e
clica (o beacon registra view + cliques, sem identificar quem).

## Verificação feita (10/12/2026)

- `pnpm check` (tsc): sem erros.
- `pnpm test`: **82/82 passando** — 78 que já existiam + 4 novos em
  `server/presell/analytics.test.ts`: tablet vs mobile (iPad, Android
  sem "mobile", iPhone continua mobile), `classifyTrafficSource`
  (social/direct/search/other, por UTM e por referrer), dispositivos +
  origens agregados com percentual sobre os eventos, e Top Links com
  labels resolvidos da config (botão, rede, destaque + fallback para o id
  quando o elemento não está na config).
- `pnpm build`: ok. O bundle gerado contém os novos textos ("Top Origem",
  "Desempenho de cliques", "Origens de tráfego", "Localização não coletada").
- Smoke test local com o TiDB real (`node dist/index.js`, produção):
  `/api/health` 200, `/` 200, `/login` 200, `/p/flagras00` 200.
- Resumo real contra o TiDB: `getAnalyticsSummary` da página `flagras00`
  retorna todos os campos novos (`topLinks`, `trafficSources`, `devices`,
  `clickRate`, `daily` com 30 dias) — zerados, porque a página ainda não
  recebeu visitas. O painel em si é React no navegador e não foi aberto
  num browser neste teste; a renderização é coberta por `tsc` + build.
