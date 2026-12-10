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
| `SESSION_SECRET` | Um segredo longo e aleatório (obrigatório — sem ele o login falha em produção) |
| `ADMIN_EMAIL` | Email do admin (só para criar o primeiro usuário) |
| `ADMIN_PASSWORD` | Senha do admin (mín. 8 caracteres; só para criar o primeiro usuário) |
| `NODE_ENV` | `production` |

> O `server/db.ts` já trata o SSL do TiDB: o `?sslaccept=strict` é removido
> da URL e o SSL é passado explicitamente ao mysql2. Sem isso a conexão
> falharia, porque o mysql2 ignora esse parâmetro.

Depois de salvar as variáveis, faça **Redeploy**.

## 3b. Criar o admin e rodar a migration 0004 (1x)

As tabelas 0000–0003 já existem no guia original; a migration nova é a
`0004_add_password_hash` (coluna `passwordHash` em `users`, para o login
local). Rode as migrations e crie o admin:

```bash
DATABASE_URL='mysql://...:4000/test?sslaccept=strict' pnpm db:migrate
ADMIN_EMAIL='voce@exemplo.com' ADMIN_PASSWORD='senha-forte' DATABASE_URL='mysql://...:4000/test?sslaccept=strict' pnpm create-admin
```

Depois disso, entre em `https://secretly.vercel.app/login` com esse email e senha.

## 4. Criar as tabelas (1x, antes de usar)

Com a `DATABASE_URL` do TiDB no seu computador:

```bash
DATABASE_URL='mysql://...:4000/test?sslaccept=strict' pnpm tsx scripts/migrate.ts
```

(O `pnpm db:migrate` do drizzle-kit usa a URL crua e pode falhar no TiDB por
causa do SSL — por isso existe o `scripts/migrate.ts`, que usa o mesmo
`getDb()` do app.)

## 4b. Publicar a página /p/flagras00 sem depender do editor (atalho)

A página pública não precisa de login: ela só lê a linha publicada no
banco. O script `scripts/seed-flagras00.ts` cria essa linha com o
conteúdo inicial do @flagras00 (nome, bio, foto, botão do Instagram e 3
reels em destaque) — dá pra rodar logo depois das migrations. Se
`ADMIN_PASSWORD` estiver definida, o seed também define a senha do dono
(hash scrypt), então dá pra entrar em `/login` com `ADMIN_EMAIL`:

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

- **Uploads na Vercel:** o storage agora é local em disco. Na Vercel o
  disco é efêmero — imagens enviadas pelo editor podem sumir entre
  invocações. Em servidor persistente (local/Docker/Railway) elas duram.
  As fotos do seed não têm esse problema: elas já vão no build, em
  `client/public/images/flagras00/`.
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
