-- Alleen voor een nieuw, geïsoleerd L1-testcluster. De migratie draait als eigenaar.
REVOKE ALL ON DATABASE reglab_synthetic FROM PUBLIC;
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
CREATE EXTENSION IF NOT EXISTS pg_trgm;

CREATE TABLE IF NOT EXISTS dev_instance (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  marker text NOT NULL,
  synthetic_only boolean NOT NULL CHECK (synthetic_only)
);
CREATE TABLE IF NOT EXISTS dev_session (
  token_hash text PRIMARY KEY,
  actor text NOT NULL CHECK (actor IN ('Gebruiker','Beheerder')),
  expires_at timestamptz NOT NULL
);
CREATE TABLE IF NOT EXISTS import_batch (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  actor text NOT NULL,
  dry_run boolean NOT NULL DEFAULT true
);
CREATE TABLE IF NOT EXISTS import_item (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  batch_id uuid NOT NULL REFERENCES import_batch,
  ordinal integer NOT NULL CHECK (ordinal > 0),
  state text NOT NULL DEFAULT 'queued' CHECK (state IN
    ('queued','active','new','unchanged','version','excluded','review')),
  reason_code text,
  UNIQUE (batch_id, ordinal)
);
CREATE TABLE IF NOT EXISTS dossier (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  rlm text UNIQUE NOT NULL
);
CREATE TABLE IF NOT EXISTS dossier_version (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  dossier_id uuid NOT NULL REFERENCES dossier,
  item_id uuid UNIQUE NOT NULL REFERENCES import_item,
  revision integer NOT NULL CHECK (revision > 0),
  office_number text,
  title text NOT NULL,
  opened_on date,
  published boolean NOT NULL DEFAULT false,
  UNIQUE (dossier_id,revision)
);
CREATE UNIQUE INDEX IF NOT EXISTS one_published ON dossier_version(dossier_id) WHERE published;
CREATE INDEX IF NOT EXISTS dossier_title ON dossier_version USING gin(lower(title) gin_trgm_ops);
CREATE INDEX IF NOT EXISTS dossier_number ON dossier_version(office_number);
CREATE INDEX IF NOT EXISTS dossier_date ON dossier_version(opened_on);
CREATE TABLE IF NOT EXISTS party (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  version_id uuid NOT NULL REFERENCES dossier_version,
  role_label text NOT NULL,
  rlc text, client_number text, display_name text NOT NULL
);
CREATE INDEX IF NOT EXISTS party_title ON party USING gin(lower(display_name) gin_trgm_ops);
CREATE INDEX IF NOT EXISTS party_rlc ON party(rlc);
CREATE INDEX IF NOT EXISTS party_number ON party(client_number);
CREATE TABLE IF NOT EXISTS document (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  version_id uuid NOT NULL REFERENCES dossier_version,
  kind text NOT NULL CHECK(kind IN ('report','attachment')),
  object_id uuid NOT NULL UNIQUE,
  sealed_name bytea NOT NULL,
  media_type text NOT NULL,
  bytes bigint NOT NULL CHECK(bytes >= 0),
  fingerprint bytea NOT NULL,
  key_version text NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS one_report ON document(version_id) WHERE kind='report';
CREATE TABLE IF NOT EXISTS audit_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  actor text NOT NULL, action text NOT NULL CHECK (action IN
    ('login','logout','access','import','search','open','preview','download','audit')),
  outcome text NOT NULL CHECK(outcome IN ('started','success','denied','error','interrupted')),
  correlation uuid NOT NULL,
  dossier_id uuid,
  document_ids uuid[] NOT NULL DEFAULT '{}'
);
CREATE INDEX IF NOT EXISTS audit_time ON audit_log(recorded_at DESC);
CREATE INDEX IF NOT EXISTS audit_actor ON audit_log(actor,recorded_at DESC);
CREATE INDEX IF NOT EXISTS audit_dossier ON audit_log(dossier_id,recorded_at DESC);

GRANT CONNECT ON DATABASE reglab_synthetic TO rl_app,rl_reader,rl_importer,rl_document;
GRANT SELECT ON dev_instance TO rl_app,rl_importer,rl_document;
GRANT INSERT,SELECT,DELETE ON dev_session TO rl_app;
GRANT SELECT ON import_batch,import_item TO rl_app;
GRANT SELECT ON audit_log TO rl_reader;
GRANT INSERT(actor,action,outcome,correlation,dossier_id,document_ids)
  ON audit_log TO rl_app,rl_importer,rl_document;
GRANT SELECT(token_hash,actor,expires_at) ON dev_session TO rl_importer,rl_document;
GRANT INSERT,SELECT ON import_batch,import_item,dossier,dossier_version,party,document TO rl_importer;
GRANT UPDATE(state,reason_code) ON import_item TO rl_importer;
GRANT SELECT ON dossier_version,document TO rl_document;
CREATE OR REPLACE VIEW available_cases AS
 SELECT v.id AS version_id,v.dossier_id,d.rlm,v.office_number,v.title,v.opened_on::text AS opened,
 p.display_name,p.role_label,p.rlc,p.client_number
 FROM dossier_version v JOIN dossier d ON d.id=v.dossier_id JOIN party p ON p.version_id=v.id WHERE v.published;

ALTER TABLE import_batch ADD COLUMN IF NOT EXISTS phase text NOT NULL DEFAULT 'demo';
ALTER TABLE import_batch ADD COLUMN IF NOT EXISTS expected int NOT NULL DEFAULT 1;
ALTER TABLE import_batch ADD COLUMN IF NOT EXISTS paused boolean NOT NULL DEFAULT false;
ALTER TABLE import_item ADD COLUMN IF NOT EXISTS source_name text;
ALTER TABLE import_item ADD COLUMN IF NOT EXISTS step text;
ALTER TABLE import_item ADD COLUMN IF NOT EXISTS size_bytes int;
ALTER TABLE import_item ADD COLUMN IF NOT EXISTS file_count int;
ALTER TABLE import_item ADD COLUMN IF NOT EXISTS tries int NOT NULL DEFAULT 0;
ALTER TABLE import_item ADD COLUMN IF NOT EXISTS proof text;
ALTER TABLE document ADD COLUMN IF NOT EXISTS unreadable boolean NOT NULL DEFAULT false;
CREATE TABLE IF NOT EXISTS import_history(
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  item_id uuid REFERENCES import_item, result text, reason text,
  recorded_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS queue_idx ON import_item(batch_id,state,ordinal);
CREATE INDEX IF NOT EXISTS docs_version_idx ON document(version_id);
CREATE INDEX IF NOT EXISTS party_version_idx ON party(version_id);
GRANT SELECT,INSERT ON import_history TO rl_importer;
GRANT UPDATE (phase,paused,dry_run,expected) ON import_batch TO rl_importer;
GRANT UPDATE (step,tries,proof,file_count) ON import_item TO rl_importer;
GRANT UPDATE (published) ON dossier_version TO rl_importer;
CREATE OR REPLACE VIEW available_files AS
 SELECT d.id,v.dossier_id,d.kind,d.media_type,d.bytes::int,d.unreadable FROM document d JOIN dossier_version v ON v.id=d.version_id WHERE v.published;

ALTER TABLE document ADD COLUMN IF NOT EXISTS storage_id uuid;
ALTER TABLE dossier_version ADD COLUMN IF NOT EXISTS manifest text;
CREATE INDEX IF NOT EXISTS item_history_idx ON import_history(item_id);
GRANT SELECT ON available_cases,available_files TO rl_app;
CREATE INDEX IF NOT EXISTS waiting_idx ON import_item(batch_id,ordinal) WHERE state='queued';

-- Eén zoekregel per versie. De geïmporteerde partijen zijn na publicatie onveranderlijk.
ALTER TABLE dossier_version ADD COLUMN IF NOT EXISTS search_text text;
ALTER TABLE dossier_version ADD COLUMN IF NOT EXISTS terms text[];
CREATE OR REPLACE FUNCTION append_party_terms() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 UPDATE dossier_version v SET
   search_text=concat_ws(chr(31),coalesce(v.search_text,lower(concat_ws(chr(31),v.title,v.office_number,d.rlm))),
     lower(NEW.display_name),lower(NEW.rlc),lower(NEW.client_number)),
   terms=coalesce(v.terms,ARRAY[lower(v.title),lower(v.office_number),lower(d.rlm)]) ||
     ARRAY[lower(NEW.display_name),lower(NEW.rlc),lower(NEW.client_number)]
 FROM dossier d WHERE v.id=NEW.version_id AND d.id=v.dossier_id;
 RETURN NEW;
END $$;
CREATE OR REPLACE TRIGGER index_new_party AFTER INSERT ON party FOR EACH ROW EXECUTE FUNCTION append_party_terms();
GRANT UPDATE(search_text,terms) ON dossier_version TO rl_importer;
UPDATE dossier_version v SET
 search_text=lower(concat_ws(chr(31),v.title,v.office_number,d.rlm,
   (SELECT string_agg(concat_ws(chr(31),p.display_name,p.rlc,p.client_number),chr(31)) FROM party p WHERE p.version_id=v.id))),
 terms=ARRAY[lower(v.title),lower(v.office_number),lower(d.rlm)] ||
   ARRAY(SELECT lower(x) FROM party p CROSS JOIN LATERAL unnest(ARRAY[p.display_name,p.rlc,p.client_number]) x WHERE p.version_id=v.id)
 FROM dossier d WHERE d.id=v.dossier_id AND v.search_text IS NULL;
CREATE INDEX IF NOT EXISTS search_gin ON dossier_version USING gin(search_text gin_trgm_ops) WHERE published;
CREATE OR REPLACE VIEW available_index AS SELECT id,search_text,terms,office_number,opened_on,lower(title) AS name
 FROM dossier_version WHERE published;
GRANT SELECT ON available_index TO rl_app;

ALTER TABLE import_item ADD COLUMN IF NOT EXISTS unreadable_count int DEFAULT 0;
ALTER TABLE import_batch ADD COLUMN IF NOT EXISTS received_bytes bigint NOT NULL DEFAULT 0;
UPDATE import_batch b SET received_bytes=coalesce((SELECT sum(size_bytes) FROM import_item WHERE batch_id=b.id),0)
 WHERE phase='upload' AND received_bytes=0;
GRANT UPDATE(unreadable_count) ON import_item TO rl_importer;
GRANT UPDATE(received_bytes) ON import_batch TO rl_importer;
