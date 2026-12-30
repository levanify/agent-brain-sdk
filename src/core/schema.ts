/**
 * The database, as an ordered list of migrations. Works unchanged on Postgres 16+ and on the embedded
 * Postgres (PGlite) used on a laptop. Only the `vector` extension is required; the graph is ordinary
 * tables, walked with recursive queries.
 *
 * Isolation. Everything a brain holds carries `brain_id` first in its key and has row-level security.
 * Work inside a brain runs as the powerless role `agent_brain_app` with `app.brain_id` set, so a query
 * that forgets its filter returns nothing instead of another team's knowledge.
 */

const mine = `brain_id = nullif(current_setting('app.brain_id', true), '')::uuid`;

/**
 * With row-level security on, Postgres refuses to use a full-text index, since the match operator is
 * not "leakproof". So the index is reached only through these two small functions, which run as the
 * owner and apply the brain filter themselves. Keep them this short.
 */
const searchFunctions = (table: 'passages' | 'claims') => `
create function ${table}_frequency(words text[], cap int) returns table (word text, n int)
language sql stable security definer set search_path from current as $$
  select w, (select count(*)::int from (select 1 from ${table} t where t.terms @@ quote_literal(w)::tsquery and t.${mine} limit cap) hits)
  from unnest(words) w $$;
create function ${table}_matching(query tsquery, cap int) returns setof text
language sql stable security definer set search_path from current as $$
  select t.id from ${table} t where t.terms @@ query and t.${mine} limit cap $$;
revoke all on function ${table}_frequency(text[], int), ${table}_matching(tsquery, int) from public;
grant execute on function ${table}_frequency(text[], int), ${table}_matching(tsquery, int) to agent_brain_app;
`;

/**
 * The rows that hold the most of what was asked, each word weighed by how rare it is, and how many rows
 * hold each word. A word in more than `cap` rows does not choose rows unless it is one of the two rarest.
 */
const matching = (table: 'sources' | 'claims') => `
create function ${table}_matching(words text[], cap int, keep int) returns table (id text, counts int[])
language sql stable security definer set search_path from current as $$
  -- Read once here. Asked again for every row, this check costs more than the search.
  with me as materialized (select nullif(current_setting('app.brain_id', true), '')::uuid as brain),
  -- Rows are counted by where they are, and only the ones kept are looked up.
  hits as materialized (
    select w.i, h.at from unnest(words) with ordinality w(word, i)
      cross join lateral (select t.ctid as at from ${table} t where t.terms @@ quote_literal(w.word)::tsquery and t.brain_id = (select brain from me) limit cap) h),
  found as materialized (select i, count(*)::int as n, row_number() over (order by count(*)) as place from hits group by i),
  size as materialized (select count(*)::float8 as n from ${table} t where t.brain_id = (select brain from me) and t.terms is not null),
  weights as materialized (select i, ln(1 + greatest(0, (select n from size) - n + 0.5) / (n + 0.5)) as weight from found where n < cap or place <= 2),
  best as materialized (select h.at from hits h join weights using (i) group by h.at order by sum(weight) desc limit keep)
  select t.id, (select array_agg(coalesce(f.n, 0) order by w.i) from unnest(words) with ordinality w(word, i) left join found f on f.i = w.i)
    from ${table} t where t.ctid = any(array(select at from best)) $$;
revoke all on function ${table}_matching(text[], int, int) from public;
grant execute on function ${table}_matching(text[], int, int) to agent_brain_app;
`;

/**
 * The same answer for less work. Each word's rows are one list, a sixth of the memory, so they no longer spill
 * to disk. And a word that the server's statistics already say is in more than `cap` rows is not looked up only
 * to be left out. Embedded Postgres has no statistics and looks everything up.
 */
const matchingByList = (table: 'sources' | 'source_parts' | 'claims') => `
create or replace function ${table}_matching(words text[], cap int, keep int) returns table (id text, counts int[])
language sql stable security definer set search_path from current as $$
  -- Read once here. Asked again for every row, this check costs more than the search.
  with me as materialized (select nullif(current_setting('app.brain_id', true), '')::uuid as brain),
  known as materialized (
    select e.word, e.share * (1 - s.null_frac) * c.reltuples as n
      from pg_catalog.pg_stats s join pg_catalog.pg_class c on c.oid = '${table}'::regclass
        cross join lateral unnest(s.most_common_elems::text::text[], s.most_common_elem_freqs) e(word, share)
     where s.schemaname = c.relnamespace::regnamespace::text and s.tablename = '${table}' and s.attname = 'terms' and e.word = any(words)),
  asked as materialized (
    select w.i, w.word, coalesce(k.n >= cap, false) and row_number() over (order by coalesce(k.n, 0)) > 2 as common
      from unnest(words) with ordinality w(word, i) left join known k on k.word = w.word),
  -- Rows are counted by where they are, and only the ones kept are looked up.
  found as materialized (
    select a.i, case when a.common then cap else h.n end as n, h.places, row_number() over (order by a.common, h.n) as rarity from asked a
      cross join lateral (select count(*)::int as n, array_agg(at) as places from (
        select t.ctid as at from ${table} t where not a.common and t.terms @@ quote_literal(a.word)::tsquery and t.brain_id = (select brain from me) limit cap) hits) h
     where a.common or h.n > 0),
  size as materialized (select count(*)::float8 as n from ${table} t where t.brain_id = (select brain from me) and t.terms is not null),
  best as materialized (
    select at from found f cross join unnest(f.places) at where f.n < cap or f.rarity <= 2
     group by at order by sum(ln(1 + greatest(0, (select n from size) - f.n + 0.5) / (f.n + 0.5))) desc limit keep)
  select t.id, (select array_agg(coalesce(f.n, 0) order by w.i) from unnest(words) with ordinality w(word, i) left join found f on f.i = w.i)
    from ${table} t where t.ctid = any(array(select at from best)) $$;
`;

/** Every table that holds something of a brain needs this. */
const ownBrain = (table: string) => `
alter table ${table} enable row level security;
create policy own_brain on ${table} to agent_brain_app using (${mine}) with check (${mine});
grant select, insert, update, delete on ${table} to agent_brain_app;`;

const BRAIN_TABLES = ['sources', 'passages', 'terms', 'entities', 'names', 'claims', 'evidence', 'merges', 'skills', 'rules', 'gaps', 'tombstones', 'audit', 'model_usage'];

export const MIGRATIONS: string[] = [`
create extension if not exists vector;
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'agent_brain_app') then create role agent_brain_app nologin; end if;
-- Roles belong to the whole server: another brain's database may be making the same one right now.
exception when duplicate_object or unique_violation then null;
end $$;
do $$ begin execute format('grant agent_brain_app to %I', current_user); end $$;

-- Who. Read before a request's brain is known, so never visible to agent_brain_app.
create table brains (
  id uuid primary key, slug text not null unique, name text not null, purpose text not null default '',
  domains text[] not null default '{}', created_at timestamptz not null default now(),
  -- One organiser per brain at a time. What is pending is read from the sources, never queued here.
  lease text, lease_until timestamptz, failures int not null default 0, retry_at timestamptz, last_error text,
  tended_at timestamptz);
create table members (
  id uuid primary key, brain_id uuid not null references brains on delete cascade,
  name text not null, role text not null check (role in ('reader', 'editor', 'owner')),
  created_at timestamptz not null default now(), removed_at timestamptz);
create index on members (brain_id);
create table keys (
  hash text primary key, member_id uuid not null references members on delete cascade, label text not null,
  created_at timestamptz not null default now(), last_used_at timestamptz);
create index on keys (member_id);

-- What was fed, word for word. A changed original is a new row that replaces the old one.
create table sources (
  brain_id uuid not null references brains on delete cascade, id text not null,
  key text not null, version int not null default 1, replaced_by text,
  kind text not null, title text not null, author text, people text[] not null default '{}',
  at timestamptz not null, url text, text text not null, text_hash text not null,
  trust smallint not null, why text not null default '',
  fed_by uuid, fed_at timestamptz not null default now(), organised_at timestamptz,
  primary key (brain_id, id), unique (brain_id, key, version));
create index sources_time on sources (brain_id, at desc);
create index sources_pending on sources (brain_id, at) where organised_at is null and replaced_by is null;
create table passages (
  brain_id uuid not null, source_id text not null, n int not null,
  id text not null, heading text not null, text text not null,
  terms tsvector not null, length int not null, embedding vector, embedding_model text,
  primary key (brain_id, id), foreign key (brain_id, source_id) references sources on delete cascade);
create index passages_terms on passages using gin (terms);
create index on passages (brain_id, source_id, n);
create index passages_unembedded on passages (brain_id) where embedding_model is null;

-- What it understood.
create table terms (
  brain_id uuid not null references brains on delete cascade,
  kind text not null check (kind in ('entity', 'relation')), name text not null, about text not null,
  status text not null default 'active' check (status in ('active', 'proposed', 'rejected')),
  origin text not null check (origin in ('seed', 'owner', 'brain')),
  -- How often the organiser has wanted it. A proposal reaches an owner only once it keeps coming up.
  wanted int not null default 0,
  created_at timestamptz not null default now(), primary key (brain_id, kind, name));
create table entities (
  brain_id uuid not null references brains on delete cascade, id text not null,
  type text not null, name text not null,
  -- Merging points one entity at another and moves nothing, so it can be undone.
  merged_into text, created_at timestamptz not null default now(),
  primary key (brain_id, id), foreign key (brain_id, merged_into) references entities (brain_id, id));
create index on entities (brain_id, merged_into);
-- Every way an entity has been referred to. \`key\` is the tidied form used for matching.
create table names (
  brain_id uuid not null, entity_id text not null, key text not null, name text not null,
  source_id text, primary key (brain_id, key, entity_id),
  foreign key (brain_id, entity_id) references entities on delete cascade);
create index on names (brain_id, entity_id);
create table claims (
  brain_id uuid not null references brains on delete cascade, id text not null,
  subject text not null, relation text not null, object text, text text not null,
  status text not null default 'current' check (status in ('current', 'past', 'disputed')),
  valid_from timestamptz, valid_until timestamptz, replaced_by text, disputes text,
  trust smallint not null, created_at timestamptz not null default now(),
  terms tsvector not null, length int not null, embedding vector, embedding_model text,
  primary key (brain_id, id),
  foreign key (brain_id, subject) references entities on delete cascade,
  foreign key (brain_id, object) references entities on delete cascade);
create index claims_terms on claims using gin (terms);
create index on claims (brain_id, subject);
create index on claims (brain_id, object) where object is not null;
create index claims_unembedded on claims (brain_id) where embedding_model is null;
create table evidence (
  brain_id uuid not null, claim_id text not null, source_id text not null, quote text not null,
  primary key (brain_id, claim_id, source_id),
  foreign key (brain_id, claim_id) references claims on delete cascade,
  foreign key (brain_id, source_id) references sources on delete cascade);
create index on evidence (brain_id, source_id);
create table merges (
  brain_id uuid not null references brains on delete cascade, id text not null,
  a text not null, b text not null, reason text not null,
  status text not null default 'proposed' check (status in ('proposed', 'approved', 'rejected', 'undone')),
  created_at timestamptz not null default now(), decided_by uuid, decided_at timestamptz,
  primary key (brain_id, id), unique (brain_id, a, b),
  foreign key (brain_id, a) references entities on delete cascade,
  foreign key (brain_id, b) references entities on delete cascade);

-- What it learned to do. A version never changes once written.
create table skills (
  brain_id uuid not null references brains on delete cascade, id text not null,
  name text not null, version int not null, description text not null, body text not null, sources text[] not null,
  status text not null default 'proposed' check (status in ('proposed', 'approved', 'suspended', 'rejected', 'retired')),
  reason text, created_at timestamptz not null default now(), decided_by uuid, decided_at timestamptz,
  primary key (brain_id, id), unique (brain_id, name, version));

-- What keeps it fed.
create table rules (
  brain_id uuid not null references brains on delete cascade, id text not null, member_id uuid not null,
  name text not null, instructions text not null, schedule text not null, paused boolean not null default false,
  created_at timestamptz not null default now(), last_run_at timestamptz, primary key (brain_id, id));
create table gaps (
  brain_id uuid not null references brains on delete cascade, id text not null, key text not null, question text not null,
  times int not null default 1, last_at timestamptz not null default now(), closed_at timestamptz,
  primary key (brain_id, id), unique (brain_id, key));

-- Erased sources: no content, only a hash of the key, so a scheduled feed cannot bring them back.
create table tombstones (
  brain_id uuid not null references brains on delete cascade, key_hash text not null,
  erased_at timestamptz not null default now(), primary key (brain_id, key_hash));
-- Who did what to which records. Never their text.
create table audit (
  brain_id uuid not null references brains on delete cascade, at timestamptz not null default now(),
  member_id uuid, action text not null, ids text[] not null default '{}');
create index on audit (brain_id, at desc);
create table model_usage (
  brain_id uuid not null references brains on delete cascade, month date not null,
  calls int not null default 0, input_tokens bigint not null default 0, output_tokens bigint not null default 0,
  primary key (brain_id, month));

${BRAIN_TABLES.map(ownBrain).join('')}
${searchFunctions('passages')}
${searchFunctions('claims')}
`, `
-- Documents are ranked whole, then by their best passage, so a question whose words are spread over a
-- document still finds it. One index entry per document instead of one per passage.
drop function passages_frequency(text[], int), passages_matching(tsquery, int), claims_frequency(text[], int), claims_matching(tsquery, int);
drop index passages_terms;
alter table sources add column terms tsvector, add column length int;
-- Long values live outside the row, which keeps counting quick. What every search reads stays in it.
alter table sources set (toast_tuple_target = 128);
alter table sources alter column id set storage plain, alter column key set storage plain, alter column title set storage plain;
create aggregate terms_sum(tsvector) (sfunc = tsvector_concat, stype = tsvector, initcond = '');
update sources s set terms = p.terms, length = p.length
  from (select brain_id, source_id, terms_sum(terms) as terms, sum(length)::int as length from passages where n < 200 group by 1, 2) p
  where p.brain_id = s.brain_id and p.source_id = s.id and s.replaced_by is null;
drop aggregate terms_sum(tsvector);
create index sources_terms on sources using gin (terms);
${matching('sources')}
${matching('claims')}
`, `
-- How often each word is in a document, small enough to stay in memory. The words in \`sources.terms\` only
-- choose documents: reading them for thousands of candidates took most of a search in a large brain.
create table source_words (
  brain_id uuid not null, source_id text not null,
  -- The number of a word (see \`wordNumber\`), and at the same place how often it occurs, one byte each.
  words int[] not null, counts bytea not null,
  primary key (brain_id, source_id), foreign key (brain_id, source_id) references sources on delete cascade);
alter table source_words set (toast_tuple_target = 8160);
alter table source_words alter column words set storage external, alter column counts set storage external;
${ownBrain('source_words')}
insert into source_words (brain_id, source_id, words, counts)
  select s.brain_id, s.id, array_agg(('x' || left(md5(substr(w.lexeme, 14)), 8))::bit(32)::int order by w.lexeme),
    string_agg(set_byte('\\x00'::bytea, 0, least(coalesce(cardinality(w.positions), 1), 255)), ''::bytea order by w.lexeme)
    from sources s cross join lateral unnest(s.terms) w where s.terms is not null group by 1, 2;
update sources set terms = strip(terms) where terms is not null;
${matchingByList('sources')}
${matchingByList('claims')}
`, `
insert into terms (brain_id, kind, name, about, origin) select id, 'relation', 'code_name_for', 'project -> organisation: a code name, and what it really stands for.', 'seed' from brains on conflict do nothing;
`, `
-- People, organisations, agents and signing in live elsewhere. Here is only whom each brain is shared with:
-- \`principal\` is compared as text and never read. Like \`brains\`, out of reach of work inside a brain.
drop table keys, members;
alter table brains drop column slug, add column organization text;
create table shares (
  brain_id uuid not null references brains on delete cascade, principal text not null,
  role text not null check (role in ('viewer', 'editor', 'owner')), primary key (brain_id, principal));
create index on shares (principal);
-- Whoever did something here, by the id they have elsewhere, so that history can name them.
create table people (
  brain_id uuid not null references brains on delete cascade, id text not null, name text not null, primary key (brain_id, id));
${ownBrain('people')}
alter table sources alter column fed_by type text;
alter table merges alter column decided_by type text;
alter table skills alter column decided_by type text;
alter table rules alter column member_id type text;
-- \`agent\` is set when one did it for them.
alter table audit alter column member_id type text, add column agent text;
`, `
-- A claim can be about any number of things. Every one of them is here, its subject and object too (places 0 and 1),
-- so what speaks of an entity is one lookup.
create table claim_entities (
  brain_id uuid not null, claim_id text not null, entity_id text not null, place int not null,
  -- Not the entity: Postgres without statistics would look entities up in this key, which reads all of it.
  primary key (brain_id, claim_id, place),
  foreign key (brain_id, claim_id) references claims on delete cascade,
  foreign key (brain_id, entity_id) references entities on delete cascade);
create index on claim_entities (brain_id, entity_id);
${ownBrain('claim_entities')}
insert into claim_entities (brain_id, claim_id, entity_id, place) select brain_id, id, subject, 0 from claims;
insert into claim_entities (brain_id, claim_id, entity_id, place) select brain_id, id, object, 1 from claims where object is not null and object <> subject;

-- A long document is chosen by its parts: a tsvector holds only so many words, and a fact deep inside must not
-- drown in the length of the whole. The first part is on the source itself, the ones after it are here.
create table source_parts (
  brain_id uuid not null, source_id text not null, n int not null, id text not null,
  terms tsvector not null, length int not null, words int[] not null, counts bytea not null,
  primary key (brain_id, source_id, n), unique (brain_id, id),
  foreign key (brain_id, source_id) references sources on delete cascade);
create index source_parts_terms on source_parts using gin (terms);
${ownBrain('source_parts')}
${matchingByList('source_parts')}
revoke all on function source_parts_matching(text[], int, int) from public;
grant execute on function source_parts_matching(text[], int, int) to agent_brain_app;

-- Which address line someone was on: "you" is whoever it was sent to, not who got a copy.
-- read_to is the first passage of a long source that is still to be organised.
alter table sources add column sent_to text[] not null default '{}', add column copied_to text[] not null default '{}', add column read_to int not null default 0;

-- The file as it came. Its bytes are in the file store under the id of the source; \`unread\` says why no text could be taken from it.
-- \`thread\` is the first message of the conversation an email belongs to.
alter table sources add column file_name text, add column media_type text, add column file_size bigint, add column file_hash text,
  add column stored boolean not null default false, add column unread text, add column thread text,
  -- A document parser has still to read the file; reading_until is how long whoever took it may take. A filter has still to let it in: until then nobody finds it.
  add column to_read boolean not null default false, add column to_screen boolean not null default false, add column reading_until timestamptz,
  -- Where the date comes from. "added": it is only the day it was fed, to sort by, and when it was written is not known.
  add column dated_by text not null default 'given';
update sources set dated_by = 'added' where kind <> 'note' and at between fed_at - interval '1 minute' and fed_at + interval '1 minute';
-- The day a source said it, which in a log or in minutes is not the same for all of it.
alter table evidence add column said_at timestamptz;
update evidence e set said_at = s.at from sources s where s.brain_id = e.brain_id and s.id = e.source_id and s.dated_by <> 'added';
-- What is not a person is also known by its name written as one word, as in the address of a company.
insert into names (brain_id, entity_id, key, name, source_id) select n.brain_id, n.entity_id, replace(n.key, ' ', ''), n.name, n.source_id from names n join entities e on e.brain_id = n.brain_id and e.id = n.entity_id where e.type <> 'person' and position(' ' in n.key) > 0 and n.key not like '@%' on conflict do nothing;
create index on sources (brain_id) where to_read;
create index on sources (brain_id) where to_screen;
create index on sources (brain_id, thread) where thread is not null;
create index on sources (brain_id, file_hash) where file_hash is not null;

-- What came inside something else: the files of an email, an email in an email, the files of an archive.
create table attachments (
  brain_id uuid not null, parent_id text not null, child_id text not null, name text not null,
  -- Here only because something brought it, so it goes when the last thing that brought it goes.
  brought boolean not null,
  primary key (brain_id, parent_id, child_id),
  foreign key (brain_id, parent_id) references sources on delete cascade,
  foreign key (brain_id, child_id) references sources on delete cascade);
create index on attachments (brain_id, child_id);
${ownBrain('attachments')}

-- Files to delete from the store. A row is written before a file is stored and taken away in the transaction that
-- keeps its source, and written again when the source goes. So no crash can leave a file nobody knows of.
create table loose_files (
  brain_id uuid not null, id text not null, at timestamptz not null default now(), primary key (brain_id, id));
${ownBrain('loose_files')}
-- What may come in, and what to look for in it: for the whole brain where member_id is empty, set by an owner, and for what one person feeds.
create table policies (
  brain_id uuid not null references brains on delete cascade, member_id text not null,
  filters jsonb not null default '[]', screen text not null default '', extract text not null default '', primary key (brain_id, member_id));
${ownBrain('policies')}
-- What a filter kept out: enough to see whether it was right, and none of what it said.
create table left_out (
  brain_id uuid not null references brains on delete cascade, key text not null, title text not null, author text, at timestamptz,
  reason text not null, member_id text, left_at timestamptz not null default now(), allowed boolean not null default false, primary key (brain_id, key));
${ownBrain('left_out')}

-- Links that let whoever holds one fetch or send one file for a few minutes. Read before a brain is known.
create table tickets (
  hash text primary key, brain_id uuid not null references brains on delete cascade, what jsonb not null, expires_at timestamptz not null);
`, `
-- What each part of a source is about: one row for each name in it. \`key\` is the form names are compared in, as in
-- \`names\`, so whoever knows the other names of a thing finds them all. Part -1 is the head of a mail: who is on it.
create table labels (
  brain_id uuid not null, source_id text not null, n int not null,
  type text not null, key text not null, value text not null,
  primary key (brain_id, source_id, n, type, key), foreign key (brain_id, source_id) references sources on delete cascade);
create index on labels (brain_id, key);
${ownBrain('labels')}
alter table sources add column labelled_at timestamptz, add column labelling_until timestamptz;
create index on sources (brain_id, at) where labelled_at is null and replaced_by is null;
-- Topics come from a list that owners keep, or every text would get one of its own.
alter table terms drop constraint terms_kind_check, add constraint terms_kind_check check (kind in ('entity', 'relation', 'topic'));
`, `
-- Each brain has its own switches. Search needs neither. \`labels\` is null until somebody decides: defining a kind of thing then puts it on.
alter table brains add column facts boolean not null default false, add column labels boolean;
-- What a brain already has, it goes on getting.
update brains b set facts = exists (select 1 from claims c where c.brain_id = b.id), labels = case when exists (select 1 from sources s where s.brain_id = b.id and s.labelled_at is not null) then true end;
-- So that upkeep sees at once what has no embedding, or one of another model.
drop index passages_unembedded;
create index passages_by_embedder on passages (brain_id, embedding_model);
`, `
alter table sources add column metadata jsonb not null default '{}';
create index sources_by_metadata on sources using gin (metadata jsonb_path_ops)
  where replaced_by is null and not to_screen;
`, `
alter table sources add column read_warning text;
`, `
-- Frequent lookups on a previous version or by exact sender should not walk every email.
create index sources_by_successor on sources (brain_id, replaced_by) where replaced_by is not null;
`, `
-- RLS prevents the planner from moving a regex predicate ahead of the access check.
-- Store the normalized mailbox so the scoped equality test can use a B-tree.
alter table sources add column sender_mailbox text generated always as
  (substring(lower(author) from '(?:^|<)[[:space:]]*([^<>[:space:]]+@[^<>[:space:]]+)[[:space:]]*>?[[:space:]]*$')) stored;
create index sources_by_mailbox on sources (brain_id, sender_mailbox)
  where replaced_by is null and not to_screen;
`, `
-- Literal attribution on an original. Do not infer aliases or add names to the entity graph.
create function brain_voices(k text, writer text, mailbox text, body text) returns text[]
language sql immutable cost 500 as $$
  select array_remove(array[lower(trim(writer)), mailbox], null) ||
    case when k in ('chat', 'meeting') then array(
      select distinct lower(trim(m[1])) from regexp_matches(body,
        '(?n)^(?:\\[[0-9][^]\\n]*\\][[:blank:]]+)?([^:<>\\n]+):[[:blank:]]+', 'g') m where length(m[1]) <= 200
    ) else '{}'::text[] end
$$;
create index sources_by_voice on sources using gin (brain_voices(kind, author, sender_mailbox, text))
  where replaced_by is null and not to_screen;
-- As for sources_matching, let the planner use the index under RLS. Restrict both here and in sourceScope.
create function sources_by(names text[]) returns setof text
language sql stable security definer set search_path from current as $$
  select s.id from sources s where s.${mine} and s.replaced_by is null and not s.to_screen
    and brain_voices(s.kind, s.author, s.sender_mailbox, s.text) && names
$$;
revoke all on function sources_by(text[]) from public;
grant execute on function sources_by(text[]) to agent_brain_app;
`, `
-- When the document parser last had this file, how often it did not finish it, and how often though it finished others.
alter table sources add column reads_failed int not null default 0, add column read_tries int not null default 0, add column tried_at timestamptz;
create index on sources (tried_at) where tried_at is not null;
-- Mails and invitations from outside with the id of one of the team.
create index on sources (brain_id, left(key, -13)) where key ~ '^(event|mail):.*#[0-9a-f]{12}$';
-- The source a question quotes, so that it goes with it.
alter table merges add column source_id text;
-- Kept out by a fixed rule, which only an owner may set aside.
alter table left_out add column fixed boolean not null default false;
`];

/** Where every brain starts. Small on purpose: what does not fit is proposed, with examples, not invented. */
export const SEED_TERMS: { of: 'entity' | 'relation'; name: string; about: string }[] = [
  { of: 'entity', name: 'person', about: 'A named human being.' },
  { of: 'entity', name: 'organisation', about: 'A company, agency, team, fund or other body of people.' },
  { of: 'entity', name: 'project', about: 'A piece of ongoing work with a goal: a programme, pilot, deal or initiative.' },
  { of: 'entity', name: 'product', about: 'Something made or offered: a product, tool, system, model or service.' },
  { of: 'entity', name: 'event', about: 'A named occasion: a conference, workshop or launch. Not an ordinary meeting.' },
  { of: 'entity', name: 'place', about: 'A site, city, building or facility.' },
  { of: 'entity', name: 'topic', about: 'A subject, policy or field the team keeps coming back to.' },
  { of: 'relation', name: 'works_at', about: 'person -> organisation: employed by, or a member of.' },
  { of: 'relation', name: 'has_role', about: 'person -> organisation or project: a named role or responsibility there.' },
  { of: 'relation', name: 'knows', about: 'person -> person: met, was introduced to, reports to or works with.' },
  { of: 'relation', name: 'part_of', about: 'thing -> larger thing: a team in a company, a pilot in a programme.' },
  { of: 'relation', name: 'owns', about: 'organisation or person -> organisation or product: owns, acquired or founded.' },
  { of: 'relation', name: 'invested_in', about: 'organisation or person -> organisation: funded.' },
  { of: 'relation', name: 'supplies', about: 'organisation -> organisation, project or product: vendor, supplier, licensor or partner.' },
  { of: 'relation', name: 'customer_of', about: 'organisation -> organisation: buys from, or gives a reference for.' },
  { of: 'relation', name: 'makes', about: 'organisation or person -> product: builds or offers.' },
  { of: 'relation', name: 'uses', about: 'organisation, project or product -> product or method: relies on.' },
  { of: 'relation', name: 'located_in', about: 'anything -> place: is based, held or carried out there.' },
  { of: 'relation', name: 'decided', about: 'a decision, with who made it if known.' },
  { of: 'relation', name: 'measured', about: 'a number or amount: size, budget, score, price, result.' },
  { of: 'relation', name: 'scheduled', about: 'a date or deadline: a start, an end, a milestone.' },
  { of: 'relation', name: 'risk', about: 'a problem, dependency or concern.' },
  { of: 'relation', name: 'code_name_for', about: 'project -> organisation: a code name, and what it really stands for.' },
  { of: 'relation', name: 'related_to', about: 'any other statement or link.' },
];
