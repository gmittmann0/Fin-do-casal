# Contas do casal

App web para a Carol e o Gustavo lançarem entradas e gastos ao longo do dia, pelo celular ou pelo PC, acompanharem o gasto de cada cartão e verem no fim do mês se a conta conjunta fecha.

- **Site:** GitHub Pages (grátis)
- **Banco de dados e login:** Supabase, plano Free (grátis)
- **Leitura de PDF:** feita no próprio navegador (pdf.js); o PDF não é enviado para nenhum servidor

## O que o app faz

| Aba | Para quê |
|---|---|
| **Lançar** | No topo, o **último lançamento de cada um** ("Carol gastou R$ 45,90 no Nubank Carol · há 2 h"). Abaixo, o lançamento rápido e o botão **▦ Lançar em tabela** (várias linhas de uma vez, inclusive coladas do Excel/Google Sheets): valor, descrição, categoria, forma (cartão, débito/conta, Pix, dinheiro), qual cartão, parcelas e quem gastou. |
| **Painel** | **Sinaleiro dos cartões** (baixo / controlado / em excesso, comparando com a renda média dos últimos 3 holerites), resumo do mês com comparação com o mês anterior, gasto por cartão (e de quem em cada cartão), quem gastou, categorias, maiores gastos, últimos 6 meses, holerites detalhados e **impostos descontados mês a mês no ano**. |
| **Conta** | **Saldo em conta** acumulado mês a mês (com botão para ajustar ao saldo real do banco), **pagamentos de fatura**, **investimentos** (aportes, resgates e atualização do saldo com rendimentos) e o extrato da conta com saldo depois de cada movimento. |
| **Mês** | Todos os lançamentos por dia, com filtros por pessoa e por cartão, botão para lançar as contas fixas, copiar CSV. |
| **Importar** | **Holerite**: lê todas as linhas (salário, comissões, INSS, IRRF, plano de saúde, vale…), classifica, confere com o líquido e salva; o líquido pode entrar como entrada da conta. **Fatura**: Excel (inclusive o do C6 com senha), CSV, OFX ou PDF, cruzado com o que foi lançado — e com proteção contra duplicidade. |
| **Ajustes** | Contas fixas da conta conjunta, cartões e categorias. |

O login é só um **código**: cada um tem o seu, e o app já sabe quem entrou e quem lançou o quê.

**Já rodou uma versão anterior do `supabase.sql`?** Rode o arquivo novo por cima. Ele só acrescenta o que falta (tabelas e colunas novas) e não apaga nada.

---

## Passo a passo para colocar no ar (uns 20 minutos, uma vez só)

### 1. Criar o banco no Supabase
1. Crie uma conta em **supabase.com** e clique em **New project**. Escolha a região **South America (São Paulo)**. Anote a senha do banco que ele pedir (não é usada no app).
2. No menu do projeto, abra **SQL Editor → New query**, cole todo o conteúdo do arquivo **`supabase.sql`** e clique em **Run**. Deve aparecer "Success".

### 2. Criar os dois usuários (os "códigos")
1. Vá em **Authentication → Users → Add user → Create new user**.
2. Crie a Carol: e-mail dela, **senha = código de 6 dígitos ou mais** (ex.: `482913`), marque **Auto Confirm User**.
3. Repita para o Gustavo com **outro código**.
4. Em **Authentication → Sign In / Providers** (ou *Settings*), **desligue "Allow new users to sign up"**. Assim ninguém além de vocês dois consegue criar conta.

### 3. Pegar a URL e a chave
Em **Project Settings → API Keys**, copie:
- a **Project URL** (algo como `https://abcd1234.supabase.co`, também aparece em *Data API*);
- a **Publishable key** (começa com `sb_publishable_`). Essa chave pode ficar pública — os dados só abrem com login.

### 4. Preencher o `config.js`
Abra `config.js` e troque:
- `supabaseUrl` pela Project URL;
- `supabaseKey` pela Publishable key;
- os e-mails da Carol e do Gustavo pelos que você usou no passo 2.

### 5. Publicar no GitHub Pages
1. Crie uma conta em **github.com** e um repositório novo (ex.: `contas-do-casal`). Pode ser **público** — não há dado nenhum nos arquivos.
2. Clique em **Add file → Upload files** e arraste **todos os arquivos desta pasta**, incluindo a pasta `.github` (se o upload pelo navegador ignorar a pasta `.github`, crie o arquivo pelo botão *Add file → Create new file* com o nome `.github/workflows/manter-banco-ativo.yml` e cole o conteúdo).
3. Vá em **Settings → Pages**, em *Source* escolha **Deploy from a branch**, branch **main**, pasta **/ (root)** e salve.
4. Em 1–2 minutos o site fica em `https://SEU-USUARIO.github.io/contas-do-casal/`.

### 6. Não deixar o banco "dormir"
O plano grátis do Supabase pausa o projeto depois de cerca de uma semana sem uso (os dados não se perdem; dá para reativar no painel). Para evitar:
1. No repositório, vá em **Settings → Secrets and variables → Actions → New repository secret**.
2. Crie `SUPABASE_URL` (a Project URL) e `SUPABASE_KEY` (a Publishable key).
3. Em **Actions**, abra "Manter banco ativo" e clique **Run workflow** uma vez para testar.

### 7. Instalar no celular
Abra o link no celular → **Compartilhar → Adicionar à Tela de Início** (iPhone) ou **⋮ → Adicionar à tela inicial** (Android). Entre com o seu código.

---

## Como usar no dia a dia
- **Gastou?** Abra o app, digite o valor, toque na categoria, escolha o cartão e toque em *Lançar*. Leva uns 10 segundos. O outro vê na tela inicial que você lançou.
- **Muitos lançamentos de uma vez:** toque em **▦ Lançar em tabela**. Cada linha tem tipo, data, descrição, valor, categoria, forma, cartão, parcelas e quem. Dá para copiar várias linhas de uma planilha e colar com Ctrl+V na primeira célula (as colunas seguem a ordem da tabela, e o cabeçalho colado junto é ignorado). Ao lançar, o app avisa em amarelo as linhas com o **mesmo valor no mesmo dia** de algo já lançado. No computador é mais confortável; no celular, a tabela rola para o lado.
- **Compra dos dois** (mercado, jantar): escolha "Casal" em *Quem gastou*.
- **Início do mês:** na aba *Mês*, toque em **Lançar agora** nas contas fixas. Se a luz veio diferente, toque no lançamento e ajuste o valor.
- **Holerite:** em *Importar → Holerite*, envie o PDF. Confira as linhas: se o app mostrar **✓ Confere com o líquido do PDF**, é só salvar. Se não conferir, corrija o tipo (provento/desconto) ou o valor da linha indicada. Os descontos (INSS, IRRF, plano de saúde…) **não** viram saídas da conta, porque já saíram antes do salário cair. Eles aparecem no *Painel*, e o líquido entra como entrada.
- **Fatura fechou:** em *Importar → Fatura*, escolha o cartão e o mês de vencimento e envie o arquivo. **C6:** mande o Excel que o banco envia e digite a senha dele no campo de senha (a planilha é aberta no próprio celular/PC; a senha não é salva nem enviada). Outros bancos: Excel, CSV ou OFX são mais precisos que o PDF, mas o PDF também funciona. Quando a planilha tem o nome do titular (como no C6, com cartão adicional), cada compra já vai para a pessoa certa, e a categoria é sugerida automaticamente. Parcelas antigas (ex.: 9/12 de uma compra de fevereiro) entram no mês em que são cobradas. Confira as linhas, toque em *Conferir* e:
  - **Parece que já foi lançado** → existe um gasto com **o mesmo valor no mesmo dia** em outra forma (Pix, débito) ou outro cartão. Nada disso é lançado sozinho: toque em **É o mesmo** (o lançamento existente passa para este cartão e fica conferido) ou **São diferentes** (lança como novo);
  - **Batem** → marque como conferidos (ganham ✓);
  - **Ninguém lançou** → *Lançar* (entram como "Outros" do dono do cartão);
  - **Não está na fatura** → provavelmente cai na próxima, ou o valor foi digitado diferente.

**Dica de nome de cartão:** coloque o nome do dono (ex.: "Nubank Carol"). O que for lançado a partir da fatura já vai para a pessoa certa.

## Fechamento das faturas
Em **Ajustes → Fechamento e vencimento das faturas**, informe para cada cartão o dia em que a fatura fecha e o dia em que vence.
- A **fatura de dezembro** é a que **fecha em dezembro**. Com fechamento no dia 27, ela pega as compras de 28/11 a 27/12. Uma compra no dia 28/12 já entra na fatura de janeiro.
- No mês, os gastos no cartão contam **pela fatura**, e débito, Pix e entradas contam pela data. Isso vale para "Nos cartões", a sobra do mês, o painel e o sinaleiro. Na aba Mês aparecem as compras do fim do mês anterior que caíram nesta fatura, com o aviso "fatura de …", e um recado sobre as que já foram para a próxima.
- No lançamento, ao escolher o cartão, o app avisa em qual fatura a compra vai entrar e quando ela vence.
- Cartão sem fechamento configurado continua contando pelo mês da compra.

## Saldo em conta x sobra do mês
O topo mostra dois números diferentes, de propósito:
- **Saldo em conta**: o dinheiro de verdade na conta conjunta. Passa de um mês para o outro. Começa no último **ajuste** (o saldo que vocês informam olhando o app do banco). Depois soma as entradas e desconta o que sai da conta: débito, Pix, dinheiro, **pagamentos de fatura** e aportes. A compra no cartão só sai da conta quando a fatura é paga. Por isso, registre o pagamento (aba Conta, ou o botão no fim da conferência da fatura).
- **Sobra do mês**: entradas − gastos do mês, contando o cartão no dia da compra. Mostra se o padrão de gastos do mês cabe na renda.
- Se o saldo do app ficar diferente do banco (gasto esquecido, tarifa, rendimento), use **Ajustar saldo**. O app guarda a diferença no extrato.

## Sinaleiro dos cartões
- Renda de referência = média do **líquido** dos últimos 3 holerites mensais de cada um (13º e férias ficam de fora), somando os dois.
- Gasto = valor das faturas do mês (ou compras no crédito do mês, para cartões sem fechamento configurado). Com a fatura aberta há pelo menos 7 dias, o app também mostra a projeção "no ritmo atual" até o fechamento.
- 🟢 **Baixo** até 20% da renda · 🟡 **Controlado** até 35% · 🔴 **Em excesso** acima disso. Os limites podem ser mudados em Ajustes.
- Também aparece por pessoa, comparando os cartões de cada um com a renda dele(a). Gastos marcados como "Casal" entram só no total.

## Como as contas são feitas
- **Sobra do mês** = entradas − saídas do mês (o gasto conta no mês da compra; parcelas, uma por mês).
- **Saldo em conta** = último ajuste + entradas − débito/Pix/dinheiro − faturas pagas − aportes + resgates.
- **Investido** = último saldo atualizado + aportes − resgates.
- **Nos cartões** = soma das saídas no crédito do mês, por cartão.
- **Holerite:** proventos − descontos = líquido. O app confere com o líquido impresso no PDF.
- **Impostos no ano** = soma das linhas do grupo *Imposto* (INSS, IRRF) de todos os holerites do ano, por competência.

## Arquivos
- `index.html` — telas · `style.css` — visual · `app.js` — funcionamento
- `parsers.js` — leitura de holerite/fatura e cruzamento com os lançamentos
- `officecrypto.js` — abre planilhas do Excel protegidas por senha (no navegador)
- `config.js` — **seus dados do Supabase** · `supabase.sql` — estrutura do banco
- `.github/workflows/manter-banco-ativo.yml` — robô que evita a pausa do banco

## Limitações desta versão
- O holerite é lido pelas colunas "Vencimentos/Proventos" e "Descontos" do cabeçalho; sem cabeçalho, pelo nome de cada linha. Cada empresa tem um layout. Se algum não for lido direito, dá para corrigir as linhas na tela antes de salvar, e vale mandar o layout para ajustar o leitor.
- A fatura em PDF é lida de dois jeitos: em **colunas e seções** quando tem cabeçalho "DATA … VALOR EM R$" (caso do **Itaú**: pula os pagamentos e as "próximas faturas", junta números com espaços, pega titular e categoria e confere com o "Total dos lançamentos atuais"); ou por linhas no formato "DD/MM descrição valor" nos demais. No Itaú, algumas descrições podem aparecer com espaços no meio das palavras (vem do próprio PDF); valores e datas não são afetados.
- PDF escaneado (imagem) não é lido — use o CSV/OFX ou digite.
