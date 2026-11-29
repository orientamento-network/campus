-- Campus · 07: categorie dei corsi gestite dall'amministratore
-- Tutti possono leggerle (servono al catalogo pubblico), solo l'admin le modifica.
-- Si può eseguire più volte senza problemi.

create table if not exists public.categories (
  nome       text primary key,
  icona      text not null default 'list',
  ordine     integer not null default 0,
  created_at timestamptz not null default now()
);

alter table public.categories enable row level security;

drop policy if exists cat_sel on public.categories;
create policy cat_sel on public.categories for select using (true);
drop policy if exists cat_ins on public.categories;
create policy cat_ins on public.categories for insert with check (public.is_admin());
drop policy if exists cat_upd on public.categories;
create policy cat_upd on public.categories for update using (public.is_admin()) with check (public.is_admin());
drop policy if exists cat_del on public.categories;
create policy cat_del on public.categories for delete using (public.is_admin());

grant select on public.categories to anon, authenticated;
grant insert, update, delete on public.categories to authenticated;

-- Categorie attuali del catalogo
insert into public.categories (nome, icona, ordine) values
  ('Lavoratori', 'helmet', 1),
  ('Preposti', 'vest', 2),
  ('Dirigenti', 'brief', 3),
  ('Datori di lavoro', 'tie', 4),
  ('Figure della prevenzione', 'shield', 5),
  ('Emergenze', 'flame', 6),
  ('Attrezzature e cantiere', 'scaf', 7)
on conflict (nome) do nothing;

-- Verifica: deve mostrare le 7 categorie
select nome, icona, ordine from public.categories order by ordine;
