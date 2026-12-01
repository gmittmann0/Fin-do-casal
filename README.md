# Contas do casal

App web para a Carol e o Gustavo lançarem entradas e gastos ao longo do dia, pelo celular ou pelo PC, e verem no fim do mês se a conta fecha — e quem deve quanto para quem.

- **Site:** GitHub Pages (grátis)
- **Banco de dados e login:** Supabase, plano Free (grátis)
- **Leitura de PDF:** feita no próprio navegador (pdf.js); o PDF não é enviado para nenhum servidor

## O que o app faz

| Aba | Para quê |
|---|---|
| **Lançar** | Valor, descrição, categoria, **de quem é** (Carol, Gustavo ou Casal), forma de pagamento (cartão, débito, Pix, dinheiro), quem pagou, parcelas. |
| **Mês** | Tudo do mês por dia, filtros, totais por categoria e por cartão, botão para lançar as contas fixas do mês, copiar CSV. |
| **Casal** | Entradas, gastos individuais, parte de cada um nos gastos do casal, sobra de cada um e o **acerto**: "Gustavo deve R$ X para a Carol". |
| **Importar** | Holerite (PDF) vira entrada. Fatura (PDF, CSV ou OFX) é cruzada com o que foi lançado: o que bate, o que falta, o que sobra. |
| **Ajustes** | Contas fixas (aluguel, luz…), forma de dividir os gastos do casal (meio a meio, proporcional à renda ou percentual fixo), cartões e categorias. |

O login é só um **código**: cada um tem o seu, e o app já sabe quem entrou. Depois do primeiro acesso, o aparelho fica conectado.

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
- **Gastou?** Abre, digita o valor, toca na categoria, diz se é seu ou do casal, escolhe a forma — *Lançar*. Leva ~10 segundos.
- **Pagou algo que era do outro** (ex.: Carol pagou o aluguel do casal no Pix dela)? Marque *Casal* e *Quem pagou: Carol*. O acerto do mês já considera.
- **Início do mês:** na aba *Mês*, toque em **Lançar agora** nas contas fixas. Se a luz veio diferente, toque no lançamento e ajuste o valor.
- **Salário caiu:** *Importar → Holerite*. Se o app não achar o líquido com certeza, ele mostra os maiores valores do PDF para você tocar no certo.
- **Fatura fechou:** *Importar → Fatura*. Escolha o cartão e o mês de vencimento. **O CSV ou OFX baixado do app/site do banco é bem mais preciso que o PDF.** Confira as linhas, toque em *Conferir* e:
  - **Batem** → marque como conferidos (ganham ✓);
  - **Ninguém lançou** → *Lançar* (entram como "Outros" do dono do cartão — ajuste depois);
  - **Não está na fatura** → provavelmente cai na próxima, ou o valor foi digitado diferente.

**Dica de nome de cartão:** coloque o nome da pessoa no cartão (ex.: "Nubank Carol"). Assim, o que for lançado a partir da fatura já vai para a pessoa certa.

## Como as contas são feitas
- **Saldo do casal** = todas as entradas − todas as saídas do mês (gasto conta no mês da compra; parcelas, uma por mês).
- **Gasto de cada um** = gastos individuais + a parte dele(a) nos gastos do casal.
- **Acerto** = quanto cada um pagou de fato − quanto era dele(a). Se a Carol pagou mais do que a parte dela, o Gustavo deve a diferença.

## Arquivos
- `index.html` — telas · `style.css` — visual · `app.js` — funcionamento
- `parsers.js` — leitura de holerite/fatura, cruzamento e cálculo da divisão
- `config.js` — **seus dados do Supabase** · `supabase.sql` — estrutura do banco
- `.github/workflows/manter-banco-ativo.yml` — robô que evita a pausa do banco

## Limitações desta versão
- A leitura de PDF procura padrões comuns ("Líquido a receber", linhas "DD/MM descrição valor"). Cada banco/empresa tem um layout; se algum não for lido direito, envie o arquivo (sem dados sensíveis, ou só o texto) para ajustar o leitor.
- PDF escaneado (imagem) não é lido — use o CSV/OFX ou digite.
