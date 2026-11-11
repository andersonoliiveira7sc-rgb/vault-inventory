# Vault — Gestão de inventário gamer

Aplicação web para organizar contas de jogos, itens, estoque, anúncios e histórico. Os dados ficam salvos localmente no navegador.

## Estrutura

- `index.html`: entrada da aplicação.
- `src/main.js`: telas, interações, persistência local e importação de planilhas.
- `src/style.css`: identidade visual escura e layout responsivo.
- `scripts/sync-brainrots.js`: sincronização dos Brainrots e incomes da wiki.
- `public/brainrots.json`: catálogo local usado pela pesquisa de Brainrots.
- `package.json`: scripts e dependências do projeto.

## Executar no computador

1. Instale o Node.js (versão 20 ou superior).
2. Abra um terminal nesta pasta e execute `npm install`.
3. Execute `npm run dev`.
4. Abra no navegador o endereço mostrado pelo Vite, normalmente `http://localhost:5173`.

Para gerar a versão de produção, execute `npm run build`. Os arquivos prontos serão criados na pasta `dist`.

## Importar planilha

Na aplicação, use **Importar planilha** e selecione um arquivo `.xlsx` ou `.csv`. A primeira aba deve conter uma coluna `Nome` ou `Item`. Colunas reconhecidas: `Conta`, `Jogo`, `Rebirth`, `Categoria`, `Raridade`, `Quantidade`, `Estoque mínimo` e `Status`. Se a conta ainda não existir, ela será criada durante a importação.

## Cadastro de contas

Cadastre cada conta escolhendo um Rebirth de 10 a 19 e informe nick, senha, e-mail (opcional) e, opcionalmente, uma observação. O formulário permite gerar um nick aleatório de 7 letras maiúsculas e uma senha de 8 dígitos. Na aba **Contas**, cada categoria mostra a quantidade de cadastros; clique nela para consultar os registros. Use **Nova categoria** em **Contas Rebirth** ou **Contas com Itens** para abrir o painel de criação; digite o nome e use **Criar categoria** ou pressione Enter. Use **Cancelar** ou Escape para fechar o painel. O card da nova categoria aparece na mesma aba em que foi criada; categorias personalizadas podem ser removidas por seus cartões. Ao abrir uma categoria personalizada, **Nova conta** já seleciona esse tipo; não é necessário escolher Rebirth. Use **Adicionar outra conta** para incluir vários cadastros de uma só vez. Fora da categoria, o cadastro continua sendo individual. Nos cartões, use 🔵 para GGMAX, 🟡 para Eldorado e ⚪ para ambas as plataformas; a faixa colorida indica a seleção atual.

## Cadastro de itens

O cadastro de itens funciona independentemente da aba **Contas**. Ao criar uma conta pelo botão **Novo item**, selecione em **Tipo da conta** um Rebirth ou qualquer categoria personalizada existente; informe o nick e a senha da conta diretamente, o e-mail e a observação opcionais e, em seguida, pesquise e selecione o Brainrot. A pesquisa usa o catálogo completo da wiki, sincronizado automaticamente a cada 12 horas; para executar a atualização manualmente, rode `node scripts/sync-brainrots.js`. Ao selecionar um resultado, o campo **Income base / s** é preenchido automaticamente e pode ser ajustado. Brainrots sem income publicado na wiki podem ser encontrados e receber um income manual. Use o campo unificado **MUTAÇÕES E EFEITOS** para procurar e selecionar ambos os tipos de modificador; os ícones aparecem na ordem de seleção e podem ser removidos clicando neles. O painel mostra o income calculado e os multiplicadores aplicados. Os catálogos e ícones são sincronizados automaticamente a cada 12 horas; para atualizar manualmente as mutações, rode `node scripts/sync-mutations.js`, e para atualizar efeitos, rode `node scripts/sync-effects.js`. Cada item mostra o Brainrot, o income calculado entre colchetes e os ícones das mutações e efeitos aplicados. Os itens são agrupados pelo nick; o cartão mostra os dados da conta e o espaço restante, calculado a partir da capacidade do Rebirth (19 espaços no Rebirth 10 até 28 no Rebirth 19), e o botão **Expandir** revela os itens. Cada item cadastrado ocupa um espaço. Em cada item, marque 🔵 para GGMAX, 🟡 para Eldorado ou ⚪ para ambas as plataformas; a faixa lateral acompanha a cor selecionada. Clique novamente na cor selecionada para removê-la. Use **Adicionar item** no cartão da conta para cadastrar outro item com os dados da conta já preenchidos. A senha permanece oculta até usar **Mostrar**.

## Dados e privacidade

Esta primeira versão não requer servidor ou cadastro: os dados são armazenados no `localStorage` do navegador em uso. Limpar os dados do navegador remove esse inventário. As senhas das contas também ficam salvas localmente, sem criptografia; não reutilize senhas importantes e não compartilhe o perfil do navegador.
