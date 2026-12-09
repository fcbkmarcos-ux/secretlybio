# Plano de implementação — Secret Ly

## Rebranding Secret Ly

Rebrand incremental do produto existente, preservando banco, usuários, páginas, autenticação, rotas, uploads, editor, publicação e integração Manus. A marca pública passa a ser **Secret Ly**, com a identidade verbal “Your links. Your space. Your identity.” e identidade visual dark premium: base `#09090B`, painéis `#121216`, cards `#18181D`, bordas `#27272A`, texto branco/cinza e destaque azul elétrico `#6366F1`, com gradientes sutis azul-violeta. Atualizar textos visíveis, títulos, SEO, favicon/logo, dashboard, editor e estados públicos sem renomear identificadores técnicos, formatos de backup, chaves de storage, tabelas ou rotas existentes. A marca deve funcionar em desktop e mobile, com animações discretas e respeito a `prefers-reduced-motion`.

## Objetivo e abordagem

Evoluir o projeto atual — sem recriá-lo — de editor demonstrativo para uma plataforma multiusuário de criação, edição, gerenciamento e publicação de presells. Reutilizar React 19, Vite, Express, tRPC, Drizzle, MySQL, Manus OAuth e o Manus Storage já instalados. As configurações passam a ter o banco como fonte de verdade; `localStorage` fica restrito ao cache efêmero de sessão, largura da navegação e migração/importação explicitamente confirmada de conteúdo legado.

O recurso “Publicar” do produto cria uma versão imutável da configuração no próprio banco e a expõe em `/p/:slug`; isso não publica o aplicativo Pressell no Manus. Manter o aplicativo sem publicação automática, não ativar publicação externa e conservar rascunho separado da versão pública. A aplicação usa o origin público somente quando explicitamente configurado; não inferir domínio do cabeçalho HTTP.

## Modelo de dados e limites de confiança

Acrescentar tabelas Drizzle aditivas para páginas (`ownerId`, nome, slug único, estado, configuração JSON de rascunho, configuração JSON publicada, criação/alteração/publicação), imagens (`pageId`, chave estável Manus Storage, URL, nome, MIME, tamanho e criação) e histórico (`pageId`, `userId`, snapshot JSON, data). Manter `users` intacta. Validar JSON com schemas Zod no ingresso e na leitura; validar URLs/protocolos, cores e limites de coleção no servidor. Índices, referências e unicidade de slug ficam no schema/migration. Cada procedimento de edição verifica sessão real e propriedade da página no servidor; somente a leitura de uma página publicada por slug é anônima.

Uploads são recebidos e autorizados no servidor, checados quanto a MIME e tamanho e enviados por `storagePut` com chave gerada. Guardar a URL estável e o índice de posse no banco, nunca bytes grandes em JSON/localStorage. A infraestrutura de Storage não oferece exclusão runtime de objeto: excluir/substituir remove a referência ativa e oculta o registro sem prometer apagar fisicamente o objeto.

## Aplicação e renderização

- `client/src/App.tsx` e páginas: painel protegido, login, editor, prévia e listagem Minhas presells; registrar todas as rotas de UI no manifesto.
- `client/src/components/`: extrair editor por áreas, controles reutilizáveis de coleção/reordenação, mídia e um único componente `PresellPageView` usado tanto pela prévia quanto pela versão pública.
- `client/src/pages/`: guardar telas administrativas e a prévia do editor; `/p/:slug` é renderizada no servidor como HTML estático sem exigir bundle cliente, preservando a marca ameixa e os acentos lilás/rosa.
- `shared/`: schemas Zod, metadados SEO compartilhados e tipos serializáveis comuns ao cliente, tRPC e renderer; `RouteSeo` mantém título/descrição coerentes em navegação React.
- `drizzle/schema.ts`, `drizzle/relations.ts`, `drizzle/NNNN_*.sql` e `server/db.ts`: tabelas, relações, migração e consultas com escopo de proprietário.
- `server/routers/` ou módulos de router ao lado de `server/routers.ts`: operações autenticadas para CRUD, disponibilidade de slug, mídia, histórico, import/export e publicação; endpoint de leitura pública só retorna conteúdo publicado.
- `server/presell/publicRoute.ts`: servir `/p/:slug` em HTML inicial contendo corpo real, metadados dinâmicos, conteúdo escapado e status 404 para slug ausente/despublicado. A resposta anônima é idêntica para humanos e crawlers e não consome estado local do editor.

## Editor e experiência

Manter o dashboard de fundo quase-preto, superfícies grafite, brilho lilás/rosa, DM Sans/Manrope e a composição atual. Substituir dados codificados de “Luna Azevedo” por páginas e campos salvos do usuário. Completar áreas Perfil, Fotos, Textos, Redes sociais, Botões, Destaques, Aparência, Layout e Configurações. Botões/redes/destaques são coleções independentes com ordem persistida; ações de teclado/mover antes/depois complementam arrastar-e-soltar nativo. Redes usam logos oficiais, não caracteres genéricos. Recorte/zoom/posicionamento usam as APIs Canvas/File do browser, com validação antes de enviar.

A configuração tipada é a entrada única de `PresellPageView`. Salvar, auto-salvar com debounce, preview mobile/tablet/desktop, visualização draft/published, histórico e URL pública consomem essa mesma configuração. Presets são aplicados como proposta com confirmação e não apagam escolhas silenciosamente. Importar/restaurar configuração exige confirmação quando substitui conteúdo.

## Dependências, serving e materialidade

Usar dependências existentes e APIs nativas sempre que possível; adicionar somente uma biblioteca leve de logos sociais oficiais se necessário. Manter as URLs `/`, `/preview`, `/login`, `/p/:slug` e o roteamento de fallback/404 compatíveis com atualização direta do navegador. Não introduzir provedores externos, novas credenciais ou rotas condicionadas por User-Agent. Aplicar cache conservador a páginas públicas e nunca colocar HTML personalizado/autenticado em cache compartilhado.

## Design

**Movimento:** studio editorial escuro, mantendo a linguagem visual do MVP. **Princípios:** edição direta; prévia como produto final; controles densos mas legíveis; estados de salvamento e publicação explícitos. **Paleta:** base ameixa/grafite preservada e lilás/rosa como acentos de marca, não como cores globais impostas aos conteúdos. **Layout:** navegação do studio e área de trabalho de duas colunas no desktop, reordenada para telas menores; prévia responsiva em largura selecionável. **Assinaturas:** brilho Pressell, contornos translúcidos e blocos tipográficos Manrope/DM Sans. **Interação:** toda ação tem resultado persistente ou erro recuperável, com confirmação somente em substituições/exclusões/publicações relevantes. **Animação:** transições curtas e discretas, respeitando `prefers-reduced-motion`. **Voz:** português-BR direto e profissional — “Suas páginas, sob seu controle.” / “Salve o rascunho; publique quando estiver pronto.” **Essência:** ferramenta prática para montar presells próprias, com controle visual real e publicação independente. Marca: criativa, confiável e clara.

## Restrições de implementação

A base MySQL é compartilhada entre desenvolvimento e produção; migrações devem ser aditivas e testes não devem criar/apagar dados de demonstração nesse banco. Não alterar nem descartar linhas existentes de `users`. Nenhuma publicação do aplicativo faz parte desta execução. Sem `PUBLIC_SITE_ORIGIN` real, URLs absolutas canônicas/de compartilhamento não podem ser inventadas; informar a configuração que ficará pendente. Tratar exclusão de imagens como remoção lógica enquanto o serviço não oferece API para apagar o objeto.
