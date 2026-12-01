-- =========================================================
-- Contas do casal — estrutura do banco (Supabase / Postgres)
-- Cole tudo no SQL Editor do Supabase e clique em "Run".
-- =========================================================

-- 1) Lançamentos (entradas e saídas)
create table if not exists public.lancamentos (
  id           uuid primary key default gen_random_uuid(),
  tipo         text not null check (tipo in ('entrada','saida')),
  valor        numeric(12,2) not null check (valor > 0),
  data         date not null,
  descricao    text not null default '',
  categoria    text not null default 'Outros',
  responsavel  text not null,          -- 'carol' | 'gustavo' | 'casal'  (de quem é o gasto)
  pagou        text not null,          -- 'carol' | 'gustavo'            (quem tirou o dinheiro)
  forma        text,                   -- credito | debito | pix | dinheiro
  cartao       text,
  parcela      text,                   -- ex.: 2/10
  grupo        uuid,                   -- liga as parcelas de uma mesma compra
  fixa_id      uuid,                   -- se veio de uma conta fixa
  conferido    boolean not null default false,
  origem       text not null default 'manual',
  criado_por   uuid default auth.uid(),
  criado_em    timestamptz not null default now()
);
create index if not exists lancamentos_data_idx   on public.lancamentos (data);
create index if not exists lancamentos_cartao_idx on public.lancamentos (cartao);

-- 2) Contas fixas (aluguel, luz, internet...)
create table if not exists public.fixas (
  id           uuid primary key default gen_random_uuid(),
  descricao    text not null,
  valor        numeric(12,2) not null check (valor > 0),
  categoria    text not null default 'Casa',
  dia          int  not null default 10 check (dia between 1 and 31),
  responsavel  text not null default 'casal',
  pagou        text not null,
  forma        text not null default 'pix',
  cartao       text,
  ativa        boolean not null default true,
  criado_em    timestamptz not null default now()
);

-- 3) Ajustes compartilhados (uma linha só)
create table if not exists public.config (
  chave  text primary key,
  valor  jsonb not null
);

-- ---------- Segurança: só quem fez login acessa ----------
alter table public.lancamentos enable row level security;
alter table public.fixas       enable row level security;
alter table public.config      enable row level security;

drop policy if exists "casal" on public.lancamentos;
drop policy if exists "casal" on public.fixas;
drop policy if exists "casal" on public.config;
create policy "casal" on public.lancamentos for all to authenticated using (true) with check (true);
create policy "casal" on public.fixas       for all to authenticated using (true) with check (true);
create policy "casal" on public.config      for all to authenticated using (true) with check (true);

-- Projetos novos do Supabase exigem liberar as tabelas para a API explicitamente
grant select, insert, update, delete on public.lancamentos to authenticated;
grant select, insert, update, delete on public.fixas       to authenticated;
grant select, insert, update, delete on public.config      to authenticated;

-- ---------- Atualização ao vivo entre os dois celulares ----------
do $$ begin
  alter publication supabase_realtime add table public.lancamentos;
exception when duplicate_object then null; end $$;

-- ---------- "Ping" para o projeto gratuito não pausar ----------
-- Não lê nenhum dado; só mantém o banco ativo (usado pelo GitHub Actions).
create or replace function public.ping() returns int language sql stable as $$ select 1 $$;
grant execute on function public.ping() to anon, authenticated;
