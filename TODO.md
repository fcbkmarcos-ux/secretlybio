# TODO

## Rebranding Secret Ly
- [x] Substituir a identidade visível Pressell pela marca **Secret Ly**, mantendo todos os dados, usuários, rotas, autenticação, uploads, editor, publicação e formatos técnicos existentes. (Identidade visível restante trocada: README, títulos de rota, favicon `secretly-mark.svg`, textos de Settings, `logoUrl` local, animações CSS `secretly-*`; formato técnico `pressell-backup` e chave legada `pressell-config` preservados de propósito.)
- [x] Aplicar a identidade dark premium com fundo `#09090B`, painéis `#121216`, cards `#18181D`, bordas `#27272A`, texto branco/cinza, destaque `#6366F1` e gradientes sutis azul-violeta, sem remover funcionalidades ou comprometer mobile. (Preset "Midnight Blue" passou a ser o padrão só para páginas novas em `createDefaultPresellConfig`; páginas existentes não mudam. Conflito com plan.md — que pedia preservar a base ameixa — registrado em comentário em `shared/presell.ts`, com prioridade ao TODO.md.)
- [x] Atualizar wordmark/símbolo, favicon, metadados, títulos, descrições, SEO/Open Graph e textos das páginas administrativas e públicas para Secret Ly.
- [ ] Validar visualmente dashboard, editor, preview, login, página pública e estados de erro em desktop e mobile; executar check, testes, build e publicação somente após a validação.

## Metadados SEO e prévias de compartilhamento
- [x] Dê a cada página um título claro e uma meta descrição; adicione uma imagem de compartilhamento. Os dados são específicos por rota; a imagem é emitida apenas a partir de uma URL HTTPS pública explícita ou quando o caminho estável do projeto pode ser resolvido contra `PUBLIC_SITE_ORIGIN`. `canonical` e `og:url` exigem esse origin HTTPS explícito; nunca se usa o host da requisição ou uma URL temporária.

## Persistência, migrações e isolamento
- [x] Use MySQL, Drizzle, tRPC, a autenticação existente e Manus Storage; crie tabelas de páginas (`id`, `ownerId`, `name`, `slug`, `status`, `draftConfig`, `publishedConfig`, `createdAt`, `updatedAt`, `publishedAt`), imagens (`id`, `pageId`, `storageKey`, `imageUrl`, `fileName`, `mimeType`, `fileSize`, `createdAt`) e histórico (`id`, `pageId`, `userId`, `configurationSnapshot`, `createdAt`), com índices e relacionamentos apropriados; valide a estrutura JSON. Cada usuário acessa somente páginas autorizadas; cada presell tem ID, configuração e recursos independentes; alterações sobrevivem ao fechamento do navegador e funcionam entre dispositivos; o localStorage não é a fonte principal; use transações, migrações aditivas e tratamento de erros. A migração foi aplicada ao banco compartilhado e não foram criadas linhas de teste.

## Autenticação e painel protegido
- [x] Reutilize login/logout Manus; proteja painel, edição e prévias administrativas; aplique sessão/propriedade no servidor para operações sensíveis; não confie só no frontend nem crie autenticação paralela. Os testes exercitam procedimentos de sessão, mas falta executar o fluxo com a conta real do usuário.

## Minhas presells e visão geral
- [x] Permita criar, editar, duplicar, excluir, visualizar, publicar e despublicar várias presells; alterar nome interno e slug, verificar disponibilidade, consultar status/datas; cada página mantém fotos, botões, links, destaques e aparência independentes; duplicação cria configuração e registros de biblioteca separados. Exija confirmação para excluir. A visão geral tem total, publicadas, rascunhos, última publicação/alteração, estado das credenciais do armazenamento e atalhos para editor/página pública.

## Perfil, fotos e textos
- [x] Conecte nome, handle, subtítulo, descrição, status, selo e texto auxiliar, com visibilidade individual. Implemente upload, preview, substituição, remoção do acervo, recorte, zoom, posição horizontal/vertical, tamanho e máscara circular para JPG/JPEG/PNG/WEBP; limite/valide tipo e tamanho; ajuste borda, cor/espessura, brilho e sombra; use `storagePut`, nunca Base64/localStorage/banco para guardar imagens. Cada texto (perfil, seções, botões, destaques, identificações e rodapé) tem conteúdo, cor, família/tamanho/peso de fonte, alinhamento, altura de linha, espaçamento, margens, quebras e visibilidade; a prévia reage de imediato. A exclusão de imagem é lógica: a API disponível não apaga fisicamente o objeto do Manus Storage.

## Botões dinâmicos
- [x] Permita adicionar, excluir, duplicar, editar, ativar/desativar, reordenar por arrastar-e-soltar ou controles de teclado, alterar posição e visualizar botões ilimitados. Cada item tem nome interno, título, descrição opcional, URL, ícone/posição, fundo/cor/gradiente, texto, largura/altura, tipografia, raio, borda, sombra/brilho, animação discreta, margens, abrir na mesma/nova aba e visibilidade. Escolha ícones na biblioteca visual; valide protocolos HTTP/HTTPS e URLs; Telegram não recebe destinos inventados; cores individuais continuam separadas da cor global, com herança opt-in.

## Redes sociais
- [x] Permita adicionar, excluir, duplicar, editar nome/URL, selecionar logo oficial, cor/tamanho, ativar/desativar e reordenar Instagram, Telegram, WhatsApp, TikTok, YouTube, X, Facebook, Website e link personalizado.

## Destaques
- [x] Cada destaque tem ID, nome interno, título, categoria, descrição, imagem, destino/URL, texto de identificação e estado ativo. Implemente CRUD, duplicação, ativar/desativar, ordem, upload/substituição/remoção/recorte/posição/preview. Configure formato, altura/largura/proporção, borda/raio/sombra, overlay/opacidade e texto sobre a imagem. Remova `href="#"`; só há ação quando o destino foi configurado.

## Aparência e Layout
- [x] Ofereça fundo sólido, gradiente linear/radial com múltiplas cores/direção, imagem opcional e brilho; cores independentes para acentos, textos, botões, bordas e destaques; sombras, brilhos, opacidade/transparência, blur, bordas luminosas e transições; controles tipográficos e presets editáveis com confirmação. Implemente ordem dos componentes, espaços, alinhamento, largura, margens/padding, posição de botões, colunas/proporção de destaques e visibilidade. Reordene com arrastar-e-soltar e alternativa acessível por teclado; a página compartilhada atualiza ao editar.

## Prévia única e responsiva
- [x] Ofereça mobile/tablet/desktop, zoom, nova aba e visualização de rascunho/publicação. Prévia e página pública usam o mesmo `PresellPageView` e a mesma configuração.

## Salvamento, histórico e backup
- [x] Implemente salvar/autosalvar com debounce, estados de salvamento, falha recuperável e aviso de mudanças pendentes; Undo/Redo real; snapshots e restauração confirmada que preserva publicação; exportação e importação validadas. A importação cria uma página nova e pede confirmação, sem substituir dados existentes.

## Publicação e páginas públicas
- [x] Separe rascunho de snapshot publicado; permita editar/verificar slug, publicar/atualizar/despublicar e abrir/copiar endereço. `/p/:slug` entrega HTML SSR com configuração publicada do banco, sem login ou localStorage; rascunho/despublicada/inexistente não é exposta. Humanos e crawlers recebem o mesmo conteúdo e destinos. Rotas administrativas recebem status/metadados próprios e 404 real.

## Segurança, velocidade e acessibilidade
- [x] Valide links/protocolos e ownership, mantenha credenciais no servidor, limite corpos HTTP, não exponha configurações privadas; sem cloaking, fingerprinting ou redirects de crawler. Use lazy loading para imagens abaixo da dobra, scripts sob demanda, formatos modernos, dimensões estáveis e suporte a redução de movimento.
- [ ] Completar teste visual/interativo da área autenticada em Android, iPhone, tablet e desktop e confirmar alvos, cortes, overflow, legibilidade e espaçamento após login real.

## Verificação real e conclusão
- [x] `pnpm check`, `pnpm test` (22 testes) e `pnpm build` passaram; manifesto JSON e `git diff --check` passaram. Smoke test de produção verificou `/`, `/preview`, `/login`, `/editor/:id`, páginas 404 e `/p/:slug` inexistente, todas com metadados e status HTTP corretos. Nenhuma linha de demonstração foi inserida/excluída.
- [ ] Testar com conta real login/logout, CRUD/cópia e ownership, upload, campos, redes/botões/destaques, salvar/undo/redo, backup, publicação/anônimo, atualização em outro dispositivo e dados de página publicados. Esta validação não foi feita com dados reais para respeitar o banco compartilhado e evitar linhas de teste.
- [ ] Configurar `PUBLIC_SITE_ORIGIN` com o domínio HTTPS real depois da publicação e então validar prévia social/canonical em um crawler. Não publicar o aplicativo nem usar a URL efêmera de Preview como domínio.

## Novidades implementadas (2026-12-08)

- [x] Captura de lead na página pública (nome + WhatsApp, sem login), lista de clientes e exportação CSV; leads nunca são copiados na duplicação.
- [x] Pixel/UTM automático: links de saída marcados com a origem do visitante; origem exibida no analytics.
- [x] Teste A/B simples do botão principal (50/50, sem login) com resultado no painel.
- [x] Modelos prontos: Afiliado, Infoproduto e Perfil pessoal na criação da presell.
- [x] Prévia compartilhável do rascunho por link `/preview/<token>`, sem login, com expiração e revogação.
- [x] Duplicar com escolha de levar os dados de analytics (padrão: zerado).
- [x] Domínio próprio por presell (configurável em Configurações; vazio = /p/slug).
- [x] SEO por página (título, descrição e imagem de compartilhamento, com fallback para o gerado).
- [x] Migration `0003_add_leads_preview_ab_seo` — aplicar no banco de produção com `pnpm db:migrate`.
