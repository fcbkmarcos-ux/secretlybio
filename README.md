# Secret Ly

Editor visual de presells — crie uma página de links com a identidade da sua marca, personalize cada detalhe e compartilhe seu espaço online. React / Express / tRPC / Drizzle, adaptado do template Sandbox web-db-user.

- `pnpm dev`: servidor de desenvolvimento; respeita `PORT` (padrão 3000).
- `pnpm build` / `pnpm start`: build e serve `dist/index.js` e `dist/public/`.
- `pnpm db:migrate`: aplica as migrations versionadas. `pnpm db:push`: gera e aplica novas mudanças de schema.
- `pnpm check` / `pnpm test`: tipos e testes da aplicação.
- `pnpm create-admin`: cria o usuário admin local (precisa de `ADMIN_EMAIL` e `ADMIN_PASSWORD`).
- `pnpm seed:flagras00`: publica a página `/p/flagras00` direto no banco, sem precisar de login.

## Login e armazenamento — independentes do Manus

O Secret Ly não precisa de conta Manus: o login é local (email + senha,
hash scrypt, sessão JWT assinada com `SESSION_SECRET`) e os uploads vão
para disco local (`/uploads/`). Variáveis que importam (ver `.env.example`):

```bash
DATABASE_URL=mysql://usuario:senha@host:3306/banco
PUBLIC_SITE_ORIGIN=https://secretly.vercel.app
SESSION_SECRET=segredo-longo-e-aleatorio   # obrigatório em produção
ADMIN_EMAIL=voce@exemplo.com              # só para criar o primeiro admin
ADMIN_PASSWORD=senha-forte                # só para criar o primeiro admin
```

Primeiro acesso: crie o admin com `ADMIN_EMAIL`/`ADMIN_PASSWORD` e
`pnpm create-admin`, ou cadastre-se em `POST /api/auth/register` (só
funciona enquanto não existir nenhum usuário). Depois, entre em `/login`
com email e senha. Recursos de LLM/imagem/voz do template antigo seguem
inertes sem as variáveis `MANUS_API_*` — o fluxo principal não usa nenhum deles.

## Domínio público (`PUBLIC_SITE_ORIGIN`)

As URLs públicas completas (`/p/:slug`), o `canonical` e a imagem de compartilhamento (Open Graph/Twitter) só são emitidos a partir de um domínio HTTPS real configurado explicitamente:

```bash
PUBLIC_SITE_ORIGIN=https://secretly.vercel.app
```

- Deploy escolhido: **Vercel, em https://secretly.vercel.app**. Importe este repositório na Vercel, configure as variáveis de ambiente (`DATABASE_URL` e `PUBLIC_SITE_ORIGIN=https://secretly.vercel.app`, ver `.env.example`) e publique — o app passa a responder nesse domínio, com HTTPS automático.
- Sem `PUBLIC_SITE_ORIGIN`, o aplicativo não inventa um endereço: o botão "Copiar URL" copia apenas o caminho `/p/:slug` e avisa que falta configurar o domínio; os metadados canônicos e de compartilhamento são omitidos.
- Um valor inválido (não HTTPS, com caminho, credenciais ou query) é ignorado da mesma forma que a ausência.

## Domínio próprio por presell

Cada presell pode ter um domínio próprio (ex.: `links.meudominio.com`), configurado em Configurações → Domínio próprio:

1. No painel do seu provedor de DNS, crie um registro apontando o domínio para o servidor onde o app está publicado (um registro `A` para o IP do servidor ou `CNAME` para o hostname do app — o valor exato depende da hospedagem).
2. Preencha só o hostname no campo (sem `https://` e sem caminho) e salve.
3. Com a presell publicada, o domínio passa a servir a página na raiz (`/`).

Sem domínio configurado, nada muda: a página continua em `/p/:slug`. O domínio só responde com a presell publicada; rascunhos continuam invisíveis. O DNS precisa propagar (pode levar minutos a horas) e o certificado HTTPS do domínio é responsabilidade da hospedagem.

## Leads, analytics, teste A/B e prévia

- **Captura de lead:** ative em Leads e conversão. O formulário de nome + WhatsApp aparece na página pública, sem login para o visitante. Os contatos ficam na seção Leads do editor e podem ser exportados em CSV. Só é guardado o que o visitante digitar — sem IP, sem fingerprint. Leads nunca são copiados na duplicação.
- **Analytics:** views e cliques por botão/rede/destaque, origem (UTM) e teste A/B aparecem no painel e no detalhe da página. Links de saída recebem `utm_source`/`utm_medium` da origem do visitante, sem sobrescrever UTMs já existentes.
- **Teste A/B:** ative em Leads e conversão e preencha o título da variante B. Os visitantes são divididos 50/50, sem login; o painel mostra qual variante converte mais.
- **Prévia compartilhável:** em Configurações → Prévia compartilhável, crie um link `/preview/<token>` do rascunho. Quem abre o link vê o rascunho direto, sem login e sem etapas. O link expira (24h, 72h ou 7 dias) e pode ser revogado.
- **Modelos prontos:** na criação de uma presell, escolha Afiliado, Infoproduto ou Perfil pessoal — ou comece em branco.
- **SEO por página:** em Leads e conversão, título, descrição e imagem de compartilhamento de cada presell. Vazios, usam o SEO gerado a partir do perfil.
- **Duplicar:** ao duplicar, escolha se os dados de analytics viajam junto (padrão: zerado). Leads nunca viajam.

## Identidade

Marca pública **Secret Ly** — "Your links. Your space. Your identity." Identidade dark premium: fundo `#09090B`, painéis `#121216`, cards `#18181D`, bordas `#27272A`, destaque `#6366F1`. O preset "Midnight Blue" é o tema padrão apenas para páginas novas; páginas existentes mantêm a aparência que já tinham. Favicon e logo usam o asset local `client/public/secretly-mark.svg`.

Start with the Webdev skill's default-template guide. O projeto foi adaptado para ser independente da plataforma Manus: login local (email + senha) e storage local (`/uploads/`).

`server/_core/publicConfig.ts` expõe apenas valores públicos fixos (`projectId: "secretly"`). Segredos ficam no servidor.
