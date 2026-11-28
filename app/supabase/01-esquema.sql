-- Mola · pilates e fisioterapia
-- Banco de dados com trava por estúdio (RLS).
-- Rodar UMA vez no Supabase: SQL Editor → colar tudo → Run.

create extension if not exists pgcrypto;

-- ============ ESTRUTURA ============

create table public.admins (
  user_id uuid primary key references auth.users on delete cascade
);

create table public.estudios (
  id uuid primary key default gen_random_uuid(),
  nome text not null check (length(nome) between 2 and 120),
  cidade text,
  criado_em timestamptz not null default now()
);

-- papel: dono (vê tudo do estúdio), fisio (vê tudo, inclusive saúde), recepcao (sem ficha de saúde)
create table public.membros (
  estudio_id uuid not null references public.estudios on delete cascade,
  user_id uuid not null references auth.users on delete cascade,
  papel text not null check (papel in ('dono','fisio','recepcao')),
  primary key (estudio_id, user_id)
);

create table public.alunas (
  id uuid primary key default gen_random_uuid(),
  estudio_id uuid not null references public.estudios on delete cascade,
  nome text not null check (length(nome) between 2 and 120),
  telefone text,
  email text,
  nascimento date,
  origem text,           -- anúncio, indicação, instagram...
  anuncio text,          -- nome do anúncio que trouxe
  ativa boolean not null default true,
  consentimento_em timestamptz,  -- quando aceitou o aviso de privacidade
  criado_em timestamptz not null default now()
);
create index on public.alunas (estudio_id, nome);

-- categoria: pilates, fisioterapia, lpf, terapia_manual
-- tipo: turma (vários aparelhos), individual (sessão), avaliacao
create table public.servicos (
  id uuid primary key default gen_random_uuid(),
  estudio_id uuid not null references public.estudios on delete cascade,
  nome text not null,
  categoria text not null check (categoria in ('pilates','fisioterapia','lpf','terapia_manual')),
  tipo text not null check (tipo in ('turma','individual','avaliacao')),
  aparelho text,                 -- Reformer, Mat, Cadillac, Chair...
  capacidade int not null default 1 check (capacidade between 1 and 30),
  duracao_min int not null default 50 check (duracao_min between 10 and 240),
  ativo boolean not null default true
);

create table public.aulas (
  id uuid primary key default gen_random_uuid(),
  estudio_id uuid not null references public.estudios on delete cascade,
  servico_id uuid not null references public.servicos on delete restrict,
  inicio timestamptz not null,
  nivel text,
  instrutora text,
  capacidade int not null check (capacidade between 1 and 30),
  cancelada boolean not null default false
);
create index on public.aulas (estudio_id, inicio);

create table public.reservas (
  id uuid primary key default gen_random_uuid(),
  estudio_id uuid not null references public.estudios on delete cascade,
  aula_id uuid not null references public.aulas on delete cascade,
  aluna_id uuid not null references public.alunas on delete cascade,
  aparelho_num int not null check (aparelho_num between 1 and 30),
  status text not null default 'agendada' check (status in ('agendada','presente','falta','falta_avisada','cancelada')),
  criado_em timestamptz not null default now(),
  unique (aula_id, aluna_id),
  unique (aula_id, aparelho_num)
);

create table public.planos (
  id uuid primary key default gen_random_uuid(),
  estudio_id uuid not null references public.estudios on delete cascade,
  aluna_id uuid not null references public.alunas on delete cascade,
  nome text not null,                    -- ex.: Pilates 2x/semana, Fisioterapia 10 sessões
  categoria text not null check (categoria in ('pilates','fisioterapia','lpf','terapia_manual')),
  aulas_total int not null check (aulas_total between 1 and 400),
  inicio date not null default current_date,
  vencimento date not null,
  valor numeric(10,2),
  ativo boolean not null default true,
  criado_em timestamptz not null default now()
);

-- Funil de avaliações (quem pediu horário até fechar)
create table public.leads (
  id uuid primary key default gen_random_uuid(),
  estudio_id uuid not null references public.estudios on delete cascade,
  nome text not null,
  telefone text,
  servico text,
  horario timestamptz,
  origem text,
  anuncio text,
  etapa text not null default 'pediu' check (etapa in ('pediu','confirmada','veio','fechou','nao_fechou')),
  motivo text,
  aluna_id uuid references public.alunas on delete set null,
  criado_em timestamptz not null default now()
);
create index on public.leads (estudio_id, criado_em);

-- ===== DADOS DE SAÚDE (só dona e fisioterapeuta) =====
create table public.fichas (
  aluna_id uuid primary key references public.alunas on delete cascade,
  estudio_id uuid not null references public.estudios on delete cascade,
  queixa text,
  objetivo text,
  restricoes text,
  atualizado_em timestamptz not null default now()
);

create table public.evolucoes (
  id uuid primary key default gen_random_uuid(),
  estudio_id uuid not null references public.estudios on delete cascade,
  aluna_id uuid not null references public.alunas on delete cascade,
  data date not null default current_date,
  dor int check (dor between 0 and 10),
  flexao_cm numeric(5,1),
  nota text,
  autor uuid default auth.uid(),
  criado_em timestamptz not null default now()
);

-- Registro de quem mexeu na ficha de saúde (sem guardar o conteúdo)
create table public.auditoria (
  id bigint generated always as identity primary key,
  estudio_id uuid,
  tabela text not null,
  registro text,
  acao text not null,
  user_id uuid,
  em timestamptz not null default now()
);

-- ============ FUNÇÕES DE PERMISSÃO ============

create or replace function public.e_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.admins where user_id = auth.uid());
$$;

create or replace function public.membro_de(e uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.membros where estudio_id = e and user_id = auth.uid());
$$;

-- acesso ao dia a dia do estúdio (agenda, alunas, planos, funil)
create or replace function public.acesso(e uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.e_admin() or public.membro_de(e);
$$;

-- ficha de saúde: só dona e fisioterapeuta. O administrador (gestor de tráfego) NÃO vê.
create or replace function public.pode_ver_saude(e uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.membros
                 where estudio_id = e and user_id = auth.uid() and papel in ('dono','fisio'));
$$;

-- ============ TRAVAS (RLS) ============

alter table public.admins    enable row level security;
alter table public.estudios  enable row level security;
alter table public.membros   enable row level security;
alter table public.alunas    enable row level security;
alter table public.servicos  enable row level security;
alter table public.aulas     enable row level security;
alter table public.reservas  enable row level security;
alter table public.planos    enable row level security;
alter table public.leads     enable row level security;
alter table public.fichas    enable row level security;
alter table public.evolucoes enable row level security;
alter table public.auditoria enable row level security;

create policy "ver a si mesmo" on public.admins for select using (user_id = auth.uid());

create policy "ver estudio" on public.estudios for select using (public.acesso(id));
create policy "admin cria estudio" on public.estudios for insert with check (public.e_admin());
create policy "admin edita estudio" on public.estudios for update using (public.e_admin());
create policy "admin apaga estudio" on public.estudios for delete using (public.e_admin());

create policy "ver membros" on public.membros for select
  using (public.e_admin() or user_id = auth.uid());
create policy "admin gere membros" on public.membros for all
  using (public.e_admin()) with check (public.e_admin());

-- tabelas do dia a dia: mesmo estúdio
do $$
declare t text;
begin
  foreach t in array array['alunas','servicos','aulas','reservas','planos','leads'] loop
    execute format('create policy "mesmo estudio" on public.%I for all using (public.acesso(estudio_id)) with check (public.acesso(estudio_id))', t);
  end loop;
end $$;

create policy "saude" on public.fichas for all
  using (public.pode_ver_saude(estudio_id)) with check (public.pode_ver_saude(estudio_id));
create policy "saude" on public.evolucoes for all
  using (public.pode_ver_saude(estudio_id)) with check (public.pode_ver_saude(estudio_id));

create policy "ver auditoria" on public.auditoria for select
  using (public.pode_ver_saude(estudio_id) or public.e_admin());

-- impede trocar o estúdio de um registro filho para outro estúdio
create or replace function public.checar_mesmo_estudio() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_table_name = 'reservas' then
    if (select estudio_id from aulas where id = new.aula_id) <> new.estudio_id
       or (select estudio_id from alunas where id = new.aluna_id) <> new.estudio_id then
      raise exception 'Registro de outro estúdio';
    end if;
  elsif tg_table_name = 'aulas' then
    if (select estudio_id from servicos where id = new.servico_id) <> new.estudio_id then
      raise exception 'Registro de outro estúdio';
    end if;
  elsif tg_table_name in ('planos','fichas','evolucoes') then
    if (select estudio_id from alunas where id = new.aluna_id) <> new.estudio_id then
      raise exception 'Registro de outro estúdio';
    end if;
  end if;
  return new;
end $$;

create trigger t_mesmo_estudio before insert or update on public.reservas  for each row execute function public.checar_mesmo_estudio();
create trigger t_mesmo_estudio before insert or update on public.aulas     for each row execute function public.checar_mesmo_estudio();
create trigger t_mesmo_estudio before insert or update on public.planos    for each row execute function public.checar_mesmo_estudio();
create trigger t_mesmo_estudio before insert or update on public.fichas    for each row execute function public.checar_mesmo_estudio();
create trigger t_mesmo_estudio before insert or update on public.evolucoes for each row execute function public.checar_mesmo_estudio();

-- registro de quem mexeu na ficha de saúde
create or replace function public.registrar() returns trigger
language plpgsql security definer set search_path = public as $$
declare j jsonb;
begin
  if tg_op = 'DELETE' then j := to_jsonb(old); else j := to_jsonb(new); end if;
  insert into public.auditoria (estudio_id, tabela, registro, acao, user_id)
  values ((j->>'estudio_id')::uuid, tg_table_name,
          coalesce(j->>'id', j->>'aluna_id'),
          lower(tg_op), auth.uid());
  return null;
end $$;

create trigger t_audit after insert or update or delete on public.fichas    for each row execute function public.registrar();
create trigger t_audit after insert or update or delete on public.evolucoes for each row execute function public.registrar();

-- ============ SALDO DOS PLANOS ============
-- aulas usadas = presenças + faltas sem aviso, da mesma categoria, desde o início do plano
create or replace view public.planos_saldo with (security_invoker = true) as
select p.*,
  (select count(*) from public.reservas r
     join public.aulas a on a.id = r.aula_id
     join public.servicos s on s.id = a.servico_id
   where r.aluna_id = p.aluna_id and s.categoria = p.categoria
     and r.status in ('presente','falta')
     and a.inicio::date between p.inicio and p.vencimento) as usadas
from public.planos p;

-- ============ AÇÕES DO ADMINISTRADOR ============
-- adicionar alguém da equipe de um estúdio pelo e-mail (a pessoa já precisa ter login criado)
create or replace function public.adicionar_membro(e uuid, email_membro text, papel_membro text)
returns text language plpgsql security definer set search_path = public, auth as $$
declare uid uuid;
begin
  if not public.e_admin() then raise exception 'Só o administrador'; end if;
  select id into uid from auth.users where lower(email) = lower(trim(email_membro));
  if uid is null then return 'nao_encontrado'; end if;
  insert into public.membros (estudio_id, user_id, papel) values (e, uid, papel_membro)
  on conflict (estudio_id, user_id) do update set papel = excluded.papel;
  return 'ok';
end $$;

-- lista a equipe com e-mail (só administrador)
create or replace function public.listar_membros(e uuid)
returns table (user_id uuid, email text, papel text)
language plpgsql security definer set search_path = public, auth as $$
begin
  if not public.e_admin() then raise exception 'Só o administrador'; end if;
  return query select m.user_id, u.email::text, m.papel
    from public.membros m join auth.users u on u.id = m.user_id
    where m.estudio_id = e order by u.email;
end $$;

-- ninguém de fora (anônimo) executa nada
revoke all on all tables in schema public from anon;
revoke execute on all functions in schema public from anon, public;
grant execute on all functions in schema public to authenticated;
