-- Rodar DEPOIS de criar o seu login em Authentication → Users → Add user.
-- Troque o e-mail abaixo pelo e-mail que você usou no login e clique em Run.

insert into public.admins (user_id)
select id from auth.users where email = 'SEU-EMAIL-AQUI'
on conflict do nothing;

-- Conferir: deve aparecer 1 linha
select u.email from public.admins a join auth.users u on u.id = a.user_id;
