# Secret Ly sem Manus — login local e storage local

> Preparado em 10/12/2026. O projeto não precisa mais de conta Manus: o login
> agora é email + senha (hash scrypt, sessão JWT) e os uploads vão para disco
> local (`/uploads/`). Páginas públicas, leads, analytics, seed, Vercel e TiDB
> continuam funcionando como antes.

## O que mudou

### Login local (email + senha, dono único)

- **Banco:** coluna nova `passwordHash varchar(255)` em `users`
  (`drizzle/schema.ts`) + migration `drizzle/0004_add_password_hash.sql`
  (`ALTER TABLE users ADD COLUMN passwordHash VARCHAR(255)`).
- **Hash:** `server/_core/password.ts` — Node `crypto.scrypt`, formato
  `scrypt:<salt hex>:<hash hex>`, verificação com `timingSafeEqual`
  (sem bcrypt, nada novo instalado).
- **Sessão:** `server/_core/sdk.ts` não chama mais nenhum servidor Manus.
  Mantém `createSessionToken` / `signSession` / `verifySession` com JWT
  HS256 assinado com `SESSION_SECRET`, appId fixo `"secretly"`.
  `authenticateRequest` lê cookie ou Bearer, verifica o JWT e busca o
  usuário no banco por `openId` — sem chamada externa. O caminho cron/Manus
  foi removido.
- **Rotas** (`server/_core/localAuth.ts`, ligadas em `server/_core/app.ts`):
  - `POST /api/auth/login` `{email, password}` → sessão (cookie, 1 ano).
    Erro genérico em pt-BR — "Email ou senha inválidos." — sem dizer se o
    email existe. Senha errada usa hash falso para não vazar o tempo.
  - `POST /api/auth/logout` → limpa o cookie.
  - `POST /api/auth/register` `{email, password}` (mín. 8 caracteres) →
    só cria conta quando ainda **não existe nenhum usuário** (primeiro
    acesso); depois, retorna 403.
  - `GET /api/oauth/callback` → 410 ("Login com Manus removido. Entre com
    email e senha em /login."). O arquivo antigo `server/_core/oauth.ts`
    foi apagado.
- **Admin:** `scripts/create-admin.ts` (`pnpm create-admin`) cria/atualiza
  o admin com `ADMIN_EMAIL` / `ADMIN_PASSWORD` (nunca grava a senha em
  texto — só o hash). `scripts/seed-flagras00.ts` também define a senha do
  dono da página quando `ADMIN_PASSWORD` está presente (mín. 8 caracteres).
- **Frontend:** `/login` agora é um formulário de email + senha
  (`client/src/pages/Home.tsx`); `startLogin` em `client/src/const.ts` só
  leva para `/login`; `useAuth` redireciona para `/login` quando não há
  sessão; chaves de sessão renomeadas de `manus-*` para `secretly-*`
  (`secretly-cookie`, `secretly-runtime-user-info`); config pública do
  navegador virou fixa (`window.__SECRETLY_CONFIG__`, sem portal Manus).

### Storage local (sem Manus Storage)

- `server/storage.ts`: `storagePut` grava em disco sob
  `client/public/uploads/` (dev) ou `dist/public/uploads/` (produção, o
  mesmo critério do `serveStatic`), com nome único e rejeição de path
  traversal; retorna `/uploads/<key>`. `storageIsConfigured()` agora
  retorna `true` sempre; `storageGetSignedUrl` retorna a própria URL local.
- `server/_core/storageProxy.ts`: serve `/uploads/*` e os caminhos legados
  `/manus-storage/*` a partir de arquivos locais quando existem (404 se
  não existirem). Não chama mais o Forge — sem `MANUS_API_URL`, nada é
  tentado.
- Imagens locais `/uploads/` são aceitas como `/manus-storage/` em
  `server/_core/seo.ts`, `shared/presell.ts`, `PresellPageView` e o status
  do storage no router de presells agora diz provider `"Local"` e
  configured `true`. Slug `uploads` passou a ser reservado.

### O que foi removido

- Cliente OAuth Manus (`exchangeCodeForToken`, `getUserInfo`,
  `getUserInfoWithJwt`), `MANUS_OAUTH_API_URL`, `MANUS_PROJECT_ID`,
  `MANUS_JWT_SECRET` (substituído por `SESSION_SECRET`) e `oauth.ts`.
- Referências a "Entrar com Manus", "Conta Manus" e "MANUS STORAGE" na
  interface (agora "Sua conta" e "ARMAZENAMENTO LOCAL").

### O que ficou (de propósito)

- O código de LLM / geração de imagem / voz / notificação que usa
  `MANUS_API_URL` / `MANUS_API_KEY` continua lá, **inerte**: sem essas
  variáveis ele falha com mensagem clara ("MANUS_API_URL is not
  configured"). O fluxo principal (páginas, leads, analytics, editor,
  seed) não usa nenhum deles, e os testes deles continuam passando.

## Novas variáveis de ambiente

| Variável | Para quê |
|---|---|
| `SESSION_SECRET` | Segredo do JWT da sessão. **Obrigatório em produção** — sem ele o login falha com erro claro ("Login não configurado: defina SESSION_SECRET..."). Em dev/teste, sem ele é usado um segredo de desenvolvimento com aviso. |
| `ADMIN_EMAIL` | Email do admin (só para criar o primeiro usuário). |
| `ADMIN_PASSWORD` | Senha do admin (mín. 8 caracteres; só para criar o primeiro usuário). |
| `DATABASE_URL` | (já existia) string do TiDB Cloud. |
| `PUBLIC_SITE_ORIGIN` | (já existia) `https://secretly.vercel.app`. |

Exemplo local (`.env`, **nunca commitar**):

```bash
DATABASE_URL=mysql://usuario:senha@host:3306/banco
PUBLIC_SITE_ORIGIN=https://secretly.vercel.app
SESSION_SECRET=um-segredo-longo-e-aleatorio
ADMIN_EMAIL=voce@exemplo.com
ADMIN_PASSWORD=senha-forte-com-8-ou-mais
```

## Como criar o admin e entrar

```bash
pnpm create-admin          # com ADMIN_EMAIL e ADMIN_PASSWORD no ambiente
# ou, com o banco já migrado:
pnpm seed:flagras00        # também define a senha do dono se ADMIN_PASSWORD estiver presente
```

Depois, abra `https://secretly.vercel.app/login` e entre com esse email e
senha. Sem nenhum usuário no banco, também dá para cadastrar o primeiro
em `POST /api/auth/register` (depois do primeiro, vira 403).

## Verificação feita (10/12/2026)

- `pnpm check` (tsc): sem erros.
- `pnpm test`: **78/78 passando** — os 74 antigos + 4 novos em
  `server/localAuth.test.ts`: hash/verificação scrypt (certa, errada e
  hashes malformados), fluxo de login local com banco mockado (primeiro
  cadastro → 201, segundo → 403, senha certa → 200 + cookie de sessão,
  senha errada e email desconhecido → 401 com a mensagem genérica),
  sessão inválida e sessão de outro appId rejeitadas, e storage local
  (grava e lê de volta, URL `/uploads/`, path traversal rejeitado,
  arquivo inexistente → null).
- Testes antigos que mockavam o Manus foram atualizados:
  `server/platform.test.ts` (config público fixo, sessão ligada ao app
  `secretly`, `generateImage` agora persiste em `/uploads/` com 2
  fetches) e `server/_core/storageProxy.test.ts` (reescrito para arquivos
  locais, sem fetch externo).
- `pnpm build`: ok.
- Smoke test sem nenhuma variável `MANUS_*` (`pnpm build` +
  `node dist/index.js`, `NODE_ENV=production`): `/api/health` → 200,
  `/` → 200, `/login` → 200 com o novo formulário, `/api/oauth/callback`
  → 410, `/uploads/arquivo-inexistente` → 404, login sem
  `SESSION_SECRET` → 500 com mensagem clara, login com
  `SESSION_SECRET` e sem banco → 503 ("O banco de dados está
  indisponível no momento.").
- Seed em dry-run: configuração validada (1 botão, 1 rede social,
  3 destaques), nada gravado.

## Limitações conhecidas

- **Migration 0004 feita à mão:** o `drizzle-kit generate` precisa de um
  banco vivo e o TiDB ainda não estava conectado, então o SQL, o snapshot
  `drizzle/meta/0004_snapshot.json` e a entrada no journal foram criados
  manualmente copiando o snapshot 0003 e somando a coluna. Rode
  `pnpm db:migrate` (ou `scripts/migrate.ts`) com a `DATABASE_URL` do
  TiDB e confirme que a coluna `passwordHash` aparece em `users`.
- **Uploads na Vercel são efêmeros:** na Vercel o disco some entre
  invocações — imagens enviadas pelo editor podem desaparecer. Em servidor
  persistente (local, Docker, Railway) elas duram. As fotos do seed não
  têm esse problema (vão no build, em `client/public/images/flagras00/`).
  Se uploads duráveis forem importantes no futuro, o próximo passo é um
  storage de objetos (ex.: S3/R2) no lugar do disco.
- O `.env.example` anterior trazia um `DATABASE_URL` com cara de
  credencial real; a versão atual é placeholder. Se aquela string era
  real, **rotacione-a** no TiDB antes de usar.

## O que ainda falta para o usuário

1. Na Vercel (Settings → Environment Variables, Production): definir
   `SESSION_SECRET` (segredo longo e aleatório) e `ADMIN_PASSWORD`
   (e `ADMIN_EMAIL`, se for criar o admin por lá), além das já conhecidas
   `DATABASE_URL` e `PUBLIC_SITE_ORIGIN`.
2. Rodar a migration 0004 no TiDB (`DATABASE_URL='...' pnpm db:migrate`
   ou `scripts/migrate.ts`).
3. Criar o admin (`pnpm create-admin`) ou rodar o seed com
   `ADMIN_PASSWORD` — depois, entrar em `/login` e confirmar que o editor
   abre.
4. (Depois, opcional) trocar o storage local por um storage de objetos
   se os uploads do editor precisarem sobreviver na Vercel.
