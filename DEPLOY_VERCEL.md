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

## 4b. Publicar a página /p/flagras00 sem depender do login (atalho)

O login e o editor dependem das variáveis `MANUS_*` (ver seção 6). Mas a
página pública não precisa de login: ela só lê a linha publicada no
banco. O script `scripts/seed-flagras00.ts` cria essa linha com o
conteúdo inicial do @flagras00 (nome, bio, foto, botão do Instagram e 3
reels em destaque) — dá pra rodar logo depois das migrations:

```bash
DATABASE_URL='mysql://usuario.root:senha@gateway...:4000/test?sslaccept=strict' pnpm seed:flagras00
```

Ele é idempotente: rodar de novo só atualiza o conteúdo. Depois disso,
`https://secretly.vercel.app/p/flagras00` já responde 200 — e o editor
pode ser resolvido depois, sem pressa.

## 5. Testar

- `https://secretly.vercel.app/api/health` → `{"status":"ok"}`
- `https://secretly.vercel.app/` → abre a home
- `https://secretly.vercel.app/login` → tela de login
- `https://secretly.vercel.app/p/flagras00` → a página do @flagras00 (depois do seed)

## 6. O que ainda pode travar (sincero)

- **Login Manus:** o login e o upload dependem das variáveis `MANUS_*`
  (`MANUS_OAUTH_API_URL`, `MANUS_JWT_SECRET`, `MANUS_PROJECT_ID`,
  `MANUS_API_URL`, `MANUS_API_KEY`). Elas não estavam no zip. Sem elas, o
  servidor sobe e a página pública funciona, mas o login vai falhar com
  `[OAuth] ERROR: MANUS_OAUTH_API_URL is not configured!`. Se você ainda tem
  o projeto original no Manus, copie essas variáveis para a Vercel. Se não
  tem, o próximo passo é trocar a autenticação — não é só deploy. **Mas
  isso não trava a bio:** com o seed da seção 4b, a página pública já
  funciona sem login; o que fica pendente é só o editor.
- **Cold start:** no plano Hobby da Vercel a função dorme quando fica sem
  uso; a primeira visita pode demorar alguns segundos, e o TiDB também
  acorda devagar. É normal no grátis.
- **Nome do projeto na Vercel:** se `secretly` já estiver em uso, a URL
  será outra (ex.: `secretly-xxx.vercel.app`). Nesse caso, ajuste a
  `PUBLIC_SITE_ORIGIN` para a URL real e faça redeploy.

## 7. Colocar na bio do Instagram (@flagras00)

Depois do seed (seção 4b), o link já funciona — não precisa esperar o
login. Coloque na bio:

```
https://secretly.vercel.app/p/flagras00
```

Quando o login estiver funcionando, dá pra editar a página no editor
visual; o conteúdo do seed é só o ponto de partida.
