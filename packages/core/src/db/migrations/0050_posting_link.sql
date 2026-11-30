-- Vários links na vaga (pedido do dono 2026-11-23): o link salvo às vezes é o do LinkedIn e a candidatura é em outro
-- site. O principal continua em `posting.posting_url`; os outros ficam aqui, com o link canônico (sem rastreio) que a
-- busca por link usa, para a mesma vaga não ser salva de novo por um link diferente.
create table posting_link (
  id            text primary key,
  posting_id    text not null references posting (id) on delete cascade,
  url           text not null,
  canonical_url text not null,
  created_at    text not null,
  unique (posting_id, canonical_url)
);
create index posting_link_canonical on posting_link (canonical_url);
