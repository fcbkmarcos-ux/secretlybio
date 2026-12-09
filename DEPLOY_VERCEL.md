# Deploy na Vercel — Secret Ly (para usar hoje)

> Preparado em 09/12/2026. O projeto já estava com `pnpm check`, `pnpm test`
> (74/74) e `pnpm build` passando. O que faltava para a Vercel foi feito aqui:
> o servidor Express foi separado em fábrica sem `listen()` (`server/_core/app.ts`
> → `dist/app.js`) e a entrada serverless `api/index.ts` + `vercel.json` foram
> criados. Sem isso, a Vercel não rodaria o servidor — ela só serve funções
> serverless, não um `node dist/index.js` sempre ligado.

## 1. Subir o código para o GitHub (1x)

O repositório local já está criado e commitado (`git log`):

```bash
cd pressell-corrigido
# crie um repositório vazio no GitHub (ex.: secretly) e rode:
git remote add origin https://github.com/SEU-USUARIO/secretly.git
git push -u origin main
```

## 2. Importar na Vercel

1. https://vercel.com/new → **Import Git Repository** → escolha `secretly`
2. Framework Preset: **Other**
3. Build Command: `pnpm build` (já vem do `vercel.json`)
4. Output Directory: `dist/public` (já vem do `vercel.json`)
5. Install Command: `pnpm install --frozen-lockfile`

## 3. Variáveis de ambiente (obrigatórias)

Em Settings → Environment Variables (marque Production):

| Variável | Valor |
|---|---|
| `DATABASE_URL` | A string do TiDB Cloud, ex.: `mysql://xxx.root:senha@gateway...:4000/test?sslaccept=strict` |
| `PUBLIC_SITE_ORIGIN` | `https://secretly.vercel.app` |
| `NODE_ENV` | `production` |

> O `server/db.ts` já trata o SSL do TiDB: o `?sslaccept=strict` é removido
> da URL e o SSL é passado explicitamente ao mysql2. Sem isso a conexão
> falharia, porque o mysql2 ignora esse parâmetro.

Depois de salvar as variáveis, faça **Redeploy**.

## 4. Criar as tabelas (1x, antes de usar)

Com a `DATABASE_URL` do TiDB no seu computador:

```bash
DATABASE_URL='mysql://...:4000/test?sslaccept=strict' pnpm tsx scripts/migrate.ts
```

(O `pnpm db:migrate` do drizzle-kit usa a URL crua e pode falhar no TiDB por
causa do SSL — por isso existe o `scripts/migrate.ts`, que usa o mesmo
`getDb()` do app.)

## 5. Testar

- `https://secretly.vercel.app/api/health` → `{"status":"ok"}`
- `https://secretly.vercel.app/` → abre a home
- `https://secretly.vercel.app/login` → tela de login

## 6. O que ainda pode travar (sincero)

- **Login Manus:** o login e o upload dependem das variáveis `MANUS_*`
  (`MANUS_OAUTH_API_URL`, `MANUS_JWT_SECRET`, `MANUS_PROJECT_ID`,
  `MANUS_API_URL`, `MANUS_API_KEY`). Elas não estavam no zip. Sem elas, o
  servidor sobe e a página pública funciona, mas o login vai falhar com
  `[OAuth] ERROR: MANUS_OAUTH_API_URL is not configured!`. Se você ainda tem
  o projeto original no Manus, copie essas variáveis para a Vercel. Se não
  tem, o próximo passo é trocar a autenticação — não é só deploy.
- **Cold start:** no plano Hobby da Vercel a função dorme quando fica sem
  uso; a primeira visita pode demorar alguns segundos, e o TiDB também
  acorda devagar. É normal no grátis.
- **Nome do projeto na Vercel:** se `secretly` já estiver em uso, a URL
  será outra (ex.: `secretly-xxx.vercel.app`). Nesse caso, ajuste a
  `PUBLIC_SITE_ORIGIN` para a URL real e faça redeploy.

## 7. Colocar na bio do Instagram (@flagras00)

Depois do login funcionar: crie a presell, publique com o slug `flagras00`
e coloque na bio:

```
https://secretly.vercel.app/p/flagras00
```
