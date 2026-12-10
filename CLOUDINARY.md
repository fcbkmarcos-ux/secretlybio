# Cloudinary grátis — imagens do editor no ar

Sem o Cloudinary, o upload do editor funciona só em dev: na Vercel o disco
da função serverless é efêmero e só de leitura, então o envio falha com
"Não foi possível enviar a imagem ao armazenamento. Tente novamente."
Com o Cloudinary (plano gratuito), a imagem vai para a nuvem e a página
recebe a URL pública dela — ela não some depois.

O plano gratuito do Cloudinary inclui 25 GB de armazenamento e 25 GB de
banda por mês, sem cartão de crédito. É mais do que suficiente para as
fotos do editor.

## 1. Criar a conta gratuita

1. Abra https://cloudinary.com/users/register/free e crie a conta com
   seu e-mail (sem cartão).
2. Confirme o e-mail, se pedirem.
3. Abra o **Dashboard** (https://console.cloudinary.com/console): lá
   aparecem **Cloud name**, **API Key** e **API Secret**. Guarde os 3 —
   o segredo só aparece ali, não cole ele em chat nem em arquivo.

## 2. Colocar as variáveis na Vercel

No projeto `secretlybio`, em **Settings > Environment Variables**,
adicione as 3 (marque **Production**):

| Variável | Valor |
|---|---|
| `CLOUDINARY_CLOUD_NAME` | o Cloud name do Dashboard |
| `CLOUDINARY_API_KEY` | a API Key do Dashboard |
| `CLOUDINARY_API_SECRET` | o API Secret do Dashboard |

Depois vá em **Deployments**, abra o menu do deploy mais recente e clique
em **Redeploy**. Sem redeploy, a função continua sem as variáveis.

## 3. Testar

1. Entre em https://secretlybio.vercel.app/login e abra o editor.
2. Na Visão geral, o cartão de armazenamento deve mostrar
   **ARMAZENAMENTO CLOUDINARY — Configurado**.
3. Em Fotos ou Destaques, envie uma imagem: ela deve aparecer na hora,
   sem a mensagem de erro.

## Como funciona (resumo técnico)

- `server/storage.ts`: com as 3 variáveis configuradas, `storagePut`
  faz upload assinado (SHA-1 com `timestamp` + `api_key`) para
  `POST https://api.cloudinary.com/v1_1/<cloud>/image/upload`, na pasta
  `secretly`, e devolve a `secure_url`. Sem elas, mantém o disco local.
- Se o Cloudinary falhar, o erro propaga — não há fallback silencioso
  para disco local em produção, porque o arquivo sumiria depois.
- As imagens que já existem (fotos do `/p/flagras00`, que vão no build)
  não mudam: nada no banco nem nas URLs antigas foi alterado.
- O segredo (`CLOUDINARY_API_SECRET`) fica só no servidor/Vercel e
  nunca vai para o navegador.
