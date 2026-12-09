# Relatório de análise e testes — Secret Ly (pressell-corrigido)

- **Data da análise:** 09/12/2026 (horário de Brasília, America/Sao_Paulo)
- **Projeto:** `~/workspace/pressell-corrigido` — app "Secret Ly", editor visual de presells (React 19 / Express / tRPC 11 / Drizzle / MySQL)
- **Ambiente de teste:** Node v24.22.1, npm 10.9.4, pnpm 10.18.0 (instalado durante o teste, ver §2). Sem arquivo `.env` no projeto e sem `DATABASE_URL`, `PUBLIC_SITE_ORIGIN` ou variáveis `MANUS_*` no ambiente — exceto quando indicado explicitamente em cada teste.
- **Regra seguida:** nenhum código-fonte foi alterado; nenhum deploy foi feito; nenhuma credencial foi inventada e nenhum banco de teste foi criado. Só foram gerados os artefatos normais de instalação/build (`node_modules/`, `dist/`) e este relatório.

## Resumo executivo

O projeto está **saudável no que dá para verificar sem banco de dados nem conta real**: a instalação funciona, a checagem de tipos passa, **todos os 74 testes passam**, o build de produção passa e o servidor **sobe e serve o frontend mesmo sem banco** — com degradação graciosa nas rotas que dependem de dados.

O que **não** foi possível validar aqui — e é o grosso do valor do app — é o fluxo com banco MySQL real e login Manus: criar/editar/publicar presell, upload de imagem, leads, analytics, preview com token real e domínio próprio. Sem `DATABASE_URL`, toda operação de dados responde "banco indisponível" (detalhes no §4).

Dois pontos merecem atenção antes de publicar:

1. **`.env.example` contém um `DATABASE_URL` com aparência de conexão real** (`mysql://…`, com host, sem marcadores de placeholder) em vez de um placeholder. Não reproduzo o valor aqui nem o utilizei. Recomendo verificar se é uma credencial real e, se for, **rotacioná-la e trocá-la por um placeholder** no exemplo.
2. **Sem banco, `/p/:slug` devolve 503 e não 404** para slug inexistente — o servidor não consegue distinguir "não existe" de "banco fora do ar" e trata tudo como indisponibilidade temporária. Com banco, o comportamento esperado (404) está implementado no código, mas não foi possível confirmá-lo neste ambiente.

## 1. O que o app faz (leitura do código e da documentação)

Lidos: `README.md`, `TODO.md`, `package.json`, `.env.example`, `server/_core/env.ts`, `drizzle/schema.ts`, `server/presell/router.ts` — e, para os pontos críticos, `server/presell/publicRoute.ts`, `preview.ts`, `leads.ts`, `analytics.ts`, `server/_core/seo.ts`, `shared/seo.ts`, `server/db.ts` e `server/_core/vite.ts`.

- **Secret Ly** é um editor visual de páginas de links ("presells"): perfil, botões, redes sociais, destaques, aparência/tema, com rascunho separado do snapshot publicado, histórico/snapshots, undo/redo, backup export/import, duplicação e modelos prontos (Afiliado, Infoproduto, Perfil pessoal).
- **Stack:** React 19 + Vite 7, Express 4, tRPC 11, Drizzle ORM + MySQL (`mysql2`), autenticação via login Manus (OAuth), uploads via Manus Storage.
- **Banco (`drizzle/schema.ts`, 7 tabelas):** `users`, `presell_pages` (id, ownerId, name, slug único, customDomain, status draft/published, draftConfig/publishedConfig JSON, publishedAt), `presell_images`, `presell_history`, `presell_leads` (só nome + WhatsApp — sem IP/fingerprint), `presell_preview_tokens` (só o hash SHA-256 do token), `presell_analytics_events` (view/button_click/social_click/highlight_click, com variante A/B e origem UTM; referrer só com origem, user-agent só com categoria).
- **Migrations presentes:** `drizzle/0000_initial_users.sql`, `0001_add_presell_platform.sql`, `0002_add_analytics_events.sql`, `0003_add_leads_preview_ab_seo.sql`.
- **Variáveis de ambiente:**
  - `DATABASE_URL` — conexão MySQL; lida de forma preguiçosa em `server/db.ts` (`getDb()` devolve `null` sem ela, sem derrubar o servidor). `drizzle.config.ts`, por outro lado, **lança erro** se `DATABASE_URL` estiver ausente (`DATABASE_URL is required to run drizzle commands`) — ou seja, `db:migrate`/`db:push` não rodam sem banco.
  - `PUBLIC_SITE_ORIGIN` — origem pública HTTPS explícita (ex.: `https://secretly.vercel.app`, conforme README e `.env.example`). Sem ela, o app não inventa domínio: o botão "Copiar URL" copia só `/p/:slug` e canonical/OG são omitidos. Valor inválido (não HTTPS, com caminho, credenciais ou query) é ignorado como se ausente (`configuredPublicOrigin()` em `server/_core/seo.ts`).
  - `MANUS_PROJECT_ID`, `MANUS_JWT_SECRET`, `MANUS_OAUTH_API_URL`, `MANUS_API_URL`, `MANUS_API_KEY`, `OWNER_OPEN_ID` — plataforma Manus (ver `server/_core/env.ts`).
  - `PORT` (padrão 3000) e `NODE_ENV`.
- **Estado do TODO.md:** quase tudo marcado como concluído, exceto a validação visual/interativa com conta real (dashboard, editor, preview, login, página pública, mobile/desktop), o teste com conta real (login/logout, CRUD, upload, publicação, etc.) e a configuração/validação de `PUBLIC_SITE_ORIGIN` após a publicação. O TODO afirma que `pnpm check`, `pnpm test` (22 testes) e `pnpm build` passaram anteriormente — **nesta execução foram 74 testes** (o número do TODO está desatualizado; ver §3).

## 2. Instalação de dependências

| Passo | Resultado |
|---|---|
| `corepack enable && corepack prepare pnpm@10.18.0 --activate` | **Falhou** — `corepack: command not found` (exit 127). O Node do ambiente (`/usr/bin/node`, v24.22.1) não traz o corepack no PATH. |
| `npm i -g pnpm@10.18.0` | **OK** — `added 1 package in 5s`; `pnpm --version` → `10.18.0`, exatamente a versão declarada em `packageManager` no `package.json`. |
| `pnpm install` (no projeto) | **OK** — concluído em 52,9 s, sem erros. Não foi preciso usar o fallback `npm install`. |

Observação: o `pnpm-lock.yaml` foi respeitado; as versões instaladas conferem com o `package.json` (ex.: `wouter 3.7.1` com o patch em `patches/wouter@3.7.1.patch`, `vitest 2.1.9`, `vite 7.3.7`, `typescript 5.9.3`).

## 3. Checagem de tipos, testes e build

Todos executados no diretório do projeto, com as saídas completas guardadas em `/tmp/pressell-test/` (`check.log`, `test.log`, `build.log`).

### 3.1 `pnpm check` — `tsc --noEmit`

- **Resultado: PASSOU (exit 0)**, sem nenhum erro de tipo.

### 3.2 `pnpm test` — `vitest run`

- **Resultado: PASSOU (exit 0) — 74 testes, 74 passed, 0 failed, 8 arquivos, duração 10,30 s.**
- Detalhamento por arquivo:
  - `server/presell/repository.test.ts` — 18 testes ✓
  - `server/presell/features.test.ts` — 17 testes ✓
  - `server/presell/analytics.test.ts` — 13 testes ✓
  - `server/presell/render.test.tsx` — 18 testes ✓
  - `server/platform.test.ts` — 5 testes ✓
  - `server/_core/storageProxy.test.ts` — 1 teste ✓
  - `server/auth.logout.test.ts` — 1 teste ✓
  - `server/presell/normalize.test.ts` — 1 teste ✓
- Avisos na saída (não falham os testes, mas valem registro):
  - `[OAuth] Initialized with baseURL:` (vazio) e `[OAuth] ERROR: MANUS_OAUTH_API_URL is not configured! Set MANUS_OAUTH_API_URL environment variable.`
  - `[Auth] Session payload missing required fields` (em `platform.test.ts` — é um caso de teste esperado, não um erro real).

### 3.3 `pnpm build` — `vite build && esbuild`

- **Resultado: PASSOU (exit 0).**
- Vite: `1819 modules transformed`, build em 9,33 s. Saída em `dist/public/` (1,1 MB no total): CSS `index-CBp3YxUu.css` 149,24 kB (gzip 27,16 kB), JS principal `index-DB0UhFRE.js` 401,76 kB (gzip 126,28 kB), `PresellEditor` 188,34 kB (gzip 51,25 kB).
- esbuild: `dist/index.js 155.3kb`.
- Avisos não bloqueantes do build: o Rollup removeu comentários com anotação `@__PURE__` em `zod/v4/core/util.js` e `zod/v4/core/regexes.js`, e houve o aviso de que `<script src="/api/platform/config.js">` em `index.html` não pode ser empacotado sem `type="module"`. Nenhum dos dois impede o build nem a execução.

## 4. Subida do servidor sem banco real (smoke test)

Não havia `.env` nem `DATABASE_URL` no ambiente. O servidor **sobe normalmente** nos três cenários testados — o banco é preguiçoso (`getDb()` retorna `null`) e só as operações de dados falham, com mensagem em português. Logs de inicialização em todos os cenários:

```text
[OAuth] Initialized with baseURL:
[OAuth] ERROR: MANUS_OAUTH_API_URL is not configured! Set MANUS_OAUTH_API_URL environment variable.
Server listening on port <porta>
```

### 4.1 Produção, sem `DATABASE_URL` e sem `PUBLIC_SITE_ORIGIN` (porta 3101, `NODE_ENV=production node dist/index.js`)

| Rota / chamada | HTTP | Resultado observado |
|---|---|---|
| `GET /api/health` | 200 | `{"status":"ok"}` |
| `GET /` | 200 | HTML da SPA, título `Secret Ly \| Your links. Your space. Your identity.`; **sem** `og:image`, `canonical` ou `og:url` (conforme projetado sem origem) |
| `GET /login` | 200 | Título `Entrar na sua conta \| Secret Ly` |
| `GET /p/slug-inexistente` | **503** | `Página temporariamente indisponível \| Secret Ly` — ver §6, item 2 |
| `GET /preview/token-invalido-qualquer` | 404 | Prévia não encontrada (token inválido/expirado/revogado devolve 404 sem revelar o motivo) |
| `GET /p/demo` (sem `ENABLE_DEMO_PREVIEW`) | 503 | Mesmo comportamento de slug inexistente sem banco |
| `GET /api/trpc/presell.publicPage.bySlug` (slug inexistente) | 200 (envelope tRPC com erro) | `{"error":{"json":{"message":"O banco de dados está indisponível no momento.","code":-32603,"data":{"code":"INTERNAL_SERVER_ERROR","httpStatus":500,"path":"presell.publicPage.bySlug"}}}}` |
| `POST /api/leads/submit` (slug inexistente) | 200 | `{"ok":false,"error":"Não foi possível registrar agora. Tente novamente em instantes."}` — HTTP 200 mesmo na falha, por desenho da rota |
| `POST /api/analytics/track` (slug inexistente) | 200 | `{"recorded":false}` — falha silenciosa, por desenho, para nunca bloquear a página pública |

Log do servidor ao acessar `/p/slug-inexistente` sem banco (erro exato):

```text
[Public presell] Rendering failed: {
  name: 'TRPCError',
  message: 'O banco de dados está indisponível no momento.',
  stack: 'TRPCError: O banco de dados está indisponível no momento.\n    at requiredDb (.../dist/index.js:917:18)\n    at async getPublishedPageBySlug (.../dist/index.js:1249:14)'
}
```

### 4.2 Produção, com `PUBLIC_SITE_ORIGIN=https://secretly.vercel.app` (porta 3102)

- `GET /` e `GET /login`: passam a emitir `og:image` e `twitter:image` absolutos (`https://secretly.vercel.app/manus-storage/async-images/HnYIZpooMi8FJtpCLkgHEY/image-1.webp`).
- **Nenhuma** das duas emite `canonical` ou `og:url`, mesmo com a origem configurada — porque `shared/seo.ts` não define `canonicalPath` para `/` nem `/login` (só a página pública `/p/:slug` define, via `publicMetadata()` em `publicRoute.ts`). É um comportamento a confirmar como intencional: hoje, só presells publicadas ganham canonical.
- `/p/slug-inexistente` continua 503 sem banco (mesmo erro do §4.1).

### 4.3 Desenvolvimento, sem banco, com página demo (porta 3103, `NODE_ENV=development ENABLE_DEMO_PREVIEW=true npx tsx server/_core/index.ts`)

- `GET /` → 200; `GET /api/health` → `{"status":"ok"}`.
- `GET /p/demo` → **200**, renderiza a página de demonstração embutida no código (perfil "Marcos Freitas", 14.427 bytes, título `Marcos Freitas | Secret Ly · links e identidade`) — prova que o SSR da página pública funciona sem banco quando há configuração disponível.
- `GET /p/slug-inexistente` → 503 (mesmo motivo do §4.1).
- Aviso adicional no log de dev (não bloqueante): `[baseline-browser-mapping] The data in this module is over two months old.`

### 4.4 Reconfirmação (porta 3105, produção, sem banco)

| Rota | HTTP |
|---|---|
| `/` | 200 (1.713 B) |
| `/login` | 200 (1.562 B) |
| `/editor/123` | 200 (1.574 B — shell da SPA; a proteção é via tRPC/sessão, não via HTTP) |
| `/xyz` (rota inexistente) | 404 (1.596 B) |
| `/p/slug-inexistente` | 503 (1.383 B) |
| `/preview/abc123` | 404 (1.286 B) |

Todos os servidores de teste foram encerrados ao fim da análise; nenhuma porta de teste (3101–3105) permaneceu em escuta e nenhum processo `node` de teste ficou rodando.

## 5. Pontos críticos verificados no código

- **Rota pública `/p/:slug`** (`server/presell/publicRoute.ts` + `repository.ts:getPublishedPageBySlug`): só entrega presell com `status = "published"` e `publishedConfig` válido; slug inválido → 404; rascunho/despublicada/inexistente → 404 (com banco); erro de banco/SSR → 503 genérico. O conteúdo é o mesmo para humanos e crawlers (sem cloaking). A/B: se o teste estiver ativo e houver título da variante B, o sorteio é `randomInt(2)` (50/50) por carregamento, sem login/identificação. UTM: `?utm_source=` tem prioridade; sem ela, usa a origem do referrer. Não foi possível testar com página real sem banco.
- **Prévia `/preview/<token>`** (`preview.ts`, `publicRoute.ts`): token aleatório de 32 bytes, só o hash SHA-256 é guardado; expiração configurável na criação (padrão 72 h, 1–720 h), revogável; expirado/revogado/inexistente → 404 sem revelar o motivo; abre o rascunho com banner "Prévia compartilhada — isto é um rascunho, não a página pública." e `robots: noindex,nofollow`. Criação/listagem/revogação exigem login + ownership (tRPC `protectedProcedure`). Não testável sem banco.
- **Leads** (`leads.ts`, `router.ts`): envio público sem login, só para slug publicado; valida nome e WhatsApp (`validateWhatsApp`); rate limit em memória de 20 envios/minuto por página; lista/contagem/exportação CSV só para o dono; leads nunca são copiados na duplicação (confirmado no código de `duplicatePage`). Sem banco, o envio devolve `{ok:false}` com HTTP 200 (ver §4.1).
- **Analytics** (`analytics.ts`): registro público via tRPC `record` e via beacon `POST /api/analytics/track`; só aceita slugs publicados, nunca devolve dados nem revela se o slug existe; rate limit de 120 eventos/minuto por página; sem banco, devolve `{recorded:false}` com HTTP 200. Agregados (7/30 dias, views, cliques por tipo, top botões/redes/destaques, origens UTM, A/B por variante) só para o dono autenticado. Sem banco, não testável.
- **Domínio próprio** (`publicRoute.ts` + `repository.ts:getPublishedPageByCustomDomain`): o handler de `/` verifica o host da requisição contra `PUBLIC_SITE_ORIGIN` e `localhost`; se for um domínio configurado numa presell **publicada**, serve a página na raiz; rascunhos não respondem. Validação/normalização do domínio em `updatePageMetadata` (com checagem de domínio já em uso por outra página). Não testável sem banco nem DNS — o certificado HTTPS é responsabilidade da hospedagem, como diz o README.
- **SEO/canonical** (`server/_core/seo.ts`, `shared/seo.ts`): `configuredPublicOrigin()` só aceita HTTPS sem caminho/credenciais/query; `canonical` e `og:url` só são emitidos quando há origem válida **e** a rota define `canonicalPath` (hoje, só `/p/:slug`); `og:image`/`twitter:image` só com URL HTTPS absoluta ou caminho `/manus-storage/` resolvido contra a origem. Verificado na prática no §4.2 (imagem aparece com origem) e no §4.1/§4.4 (nada disso aparece sem origem).
- **Segurança/ownership (lido, não testado com dados):** rotas de escrita são `protectedProcedure`; `getOwnedPage`/`requireOwnedPageRow` conferem `ownerId` em todas as operações; slug normalizado e validado; upload de imagem limitado a JPEG/PNG/WebP, 5 MB, com checagem de assinatura do arquivo; corpo JSON limitado a 8 MB (26 MB só para import de backup).

## 6. O que funciona, o que falha, o que não foi possível testar

### Funciona (verificado nesta execução)

- Instalação com pnpm 10.18.0 (após instalar o pnpm globalmente via npm; corepack indisponível).
- `pnpm check`: passou, zero erros de tipo.
- `pnpm test`: 74/74 testes passaram.
- `pnpm build`: passou (Vite + esbuild).
- Servidor de produção sobe sem banco e serve `/`, `/login`, `/editor/:id` (shell SPA) e `/api/health`.
- Rota 404 genérica (`/xyz`) devolve 404; preview com token inválido devolve 404.
- SEO: sem origem, sem canonical/OG absoluto; com `PUBLIC_SITE_ORIGIN=https://secretly.vercel.app`, `og:image` absoluto passa a ser emitido.
- Página demo `/p/demo` em dev com `ENABLE_DEMO_PREVIEW=true` renderiza SSR completa sem banco.
- Leads/analytics sem banco falham de forma silenciosa e segura (sem expor existência de slugs).

### Falha / desvia do esperado (sem banco — comportamento observado)

1. **`GET /p/:slug` inexistente devolve 503 em vez de 404 quando não há banco.** Erro exato no log: `TRPCError: O banco de dados está indisponível no momento.` (em `requiredDb`, `repository.ts:85`). É defensável (não dá para distinguir inexistente de indisponível), mas difere do que o TODO descreve como smoke test ("`/p/:slug` inexistente … com status HTTP correto") — aquele teste pressupunha banco disponível. Com banco, o 404 está implementado; sem banco, o visitante vê "Página temporariamente indisponível".
2. **Corepack indisponível no ambiente** (`corepack: command not found`, exit 127). Não é falha do projeto, mas quem for reproduzir a instalação aqui precisa instalar o pnpm via `npm i -g pnpm@10.18.0` (funcionou) em vez de `corepack prepare`.
3. **`canonical`/`og:url` não existem para `/` e `/login` mesmo com `PUBLIC_SITE_ORIGIN` configurado** — só `/p/:slug` define `canonicalPath`. Se a intenção era ter canonical na home/login, falta definir; se foi intencional, está coerente com "canonical só com origem HTTPS" mas vale documentar.

### Não foi possível testar (sem banco MySQL real nem conta Manus)

- Login/logout com conta real, sessão e `auth.me`.
- CRUD de presells, slug, duplicação (com/sem analytics), exclusão com confirmação, publicação/despublicação.
- Upload/substituição/remoção de imagens (Manus Storage) e recorte/zoom.
- Página pública real (`/p/:slug` com presell publicada), incluindo SEO/canonical/OG de uma página de verdade e o comportamento 404 de slug inexistente **com** banco.
- Preview real `/preview/<token>` (criação, expiração, revogação).
- Leads reais (envio, listagem, exportação CSV) e analytics reais (views/cliques, UTM, A/B).
- Domínio próprio (requer DNS + HTTPS na hospedagem).
- `pnpm db:migrate` / `pnpm db:push` — `drizzle.config.ts` exige `DATABASE_URL` e lança erro sem ela.
- Validação visual (desktop/mobile, editor, dashboard) — fora do escopo de testes automatizados aqui.

## 7. Próximos passos sugeridos

1. **Segurança (prioridade):** verificar o valor de `DATABASE_URL` em `.env.example` — se for uma credencial real, rotacioná-la imediatamente e substituí-la por um placeholder (ex.: `DATABASE_URL=mysql://usuario:senha@host:3306/banco`). Não commitar credenciais reais em arquivos de exemplo.
2. **Banco de testes:** subir um MySQL (local ou de homologação, sem dados reais) com `DATABASE_URL` e rodar `pnpm db:migrate`; depois repetir o smoke test — aí `/p/:slug` inexistente deve dar 404, e o fluxo completo (criar → publicar → abrir `/p/:slug` → lead → analytics) pode ser validado.
3. **Conta Manus:** configurar `MANUS_OAUTH_API_URL` (e demais variáveis `MANUS_*`) para testar login/logout e o fluxo autenticado; hoje o servidor sobe sem elas, mas loga `[OAuth] ERROR: MANUS_OAUTH_API_URL is not configured!`.
4. **Decidir/documentar:** (a) se `/` e `/login` devem ter `canonical`/`og:url` quando houver origem; (b) se o 503 de `/p/:slug` sem banco é aceitável ou se vale uma página 404 genérica quando o banco está fora (mantendo o 503 só para erro de renderização).
5. **Atualizar o TODO.md:** o número de testes está desatualizado (diz 22; são 74) e os itens de validação com conta real seguem pendentes — são os itens que realmente faltam para considerar o app validado de ponta a ponta.
6. **Deploy:** seguir o README (importar na Vercel, configurar `DATABASE_URL` e `PUBLIC_SITE_ORIGIN=https://secretly.vercel.app`, rodar as migrations 0000–0003) e só então validar prévia social/canonical num crawler real. Nenhum deploy foi feito nesta análise.
