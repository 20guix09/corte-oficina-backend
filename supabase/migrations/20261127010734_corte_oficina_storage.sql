-- A aplicação usa seu próprio login. As tabelas ficam fora da Data API.
CREATE SCHEMA IF NOT EXISTS corte_oficina;
REVOKE ALL ON SCHEMA corte_oficina FROM PUBLIC, anon, authenticated;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='corte_backend') THEN
    CREATE ROLE corte_backend NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT;
  END IF;
END $$;

CREATE TABLE corte_oficina.companies (id text PRIMARY KEY, name text NOT NULL);
CREATE TABLE corte_oficina.users (
  id text PRIMARY KEY,
  company_id text NOT NULL REFERENCES corte_oficina.companies(id),
  name text NOT NULL, email text UNIQUE NOT NULL, password text NOT NULL,
  role text NOT NULL CHECK (role IN ('admin','planejador','operador'))
);
CREATE TABLE corte_oficina.sessions (
  hash text PRIMARY KEY,
  user_id text NOT NULL REFERENCES corte_oficina.users(id) ON DELETE CASCADE,
  expires bigint NOT NULL
);
CREATE TABLE corte_oficina.records (
  id text PRIMARY KEY,
  company_id text NOT NULL REFERENCES corte_oficina.companies(id),
  kind text NOT NULL CHECK(kind IN ('project','piece','material','scrap','machine','plan')),
  project_id text,
  data jsonb NOT NULL CHECK (jsonb_typeof(data)='object'),
  version integer NOT NULL DEFAULT 1 CHECK (version > 0),
  created_at text NOT NULL, updated_at text NOT NULL,
  UNIQUE(company_id,id),
  FOREIGN KEY(company_id,project_id) REFERENCES corte_oficina.records(company_id,id) ON DELETE CASCADE
);
CREATE INDEX records_scope ON corte_oficina.records(company_id,kind,project_id);
CREATE INDEX users_company ON corte_oficina.users(company_id);
CREATE INDEX sessions_user ON corte_oficina.sessions(user_id);
CREATE INDEX sessions_expiry ON corte_oficina.sessions(expires);
CREATE TABLE corte_oficina.recovery (
  user_id text PRIMARY KEY REFERENCES corte_oficina.users(id) ON DELETE CASCADE,
  hash text UNIQUE NOT NULL, expires bigint NOT NULL
);
CREATE TABLE corte_oficina.google_accounts (
  subject text PRIMARY KEY,
  user_id text UNIQUE NOT NULL REFERENCES corte_oficina.users(id) ON DELETE CASCADE
);
CREATE TABLE corte_oficina.onboarding (
  company_id text PRIMARY KEY REFERENCES corte_oficina.companies(id),
  phone text, notice_version text, accepted_at text
);

GRANT USAGE ON SCHEMA corte_oficina TO corte_backend;
GRANT SELECT,INSERT,UPDATE,DELETE ON ALL TABLES IN SCHEMA corte_oficina TO corte_backend;
REVOKE ALL ON ALL TABLES IN SCHEMA corte_oficina FROM PUBLIC, anon, authenticated;

ALTER TABLE corte_oficina.records ENABLE ROW LEVEL SECURITY;
ALTER TABLE corte_oficina.records FORCE ROW LEVEL SECURITY;
CREATE POLICY company_records ON corte_oficina.records TO corte_backend
  USING (company_id = (SELECT current_setting('corte.company_id',true)))
  WITH CHECK (company_id = (SELECT current_setting('corte.company_id',true)));

-- O backend precisa localizar contas antes de conhecer a empresa da sessão.
-- Só a credencial do servidor recebe acesso a estas tabelas privadas.
DO $$ DECLARE tab text; BEGIN
  FOREACH tab IN ARRAY ARRAY['companies','users','sessions','recovery','google_accounts','onboarding'] LOOP
    EXECUTE format('ALTER TABLE corte_oficina.%I ENABLE ROW LEVEL SECURITY',tab);
    EXECUTE format('CREATE POLICY backend_accounts ON corte_oficina.%I TO corte_backend USING (true) WITH CHECK (true)',tab);
  END LOOP;
END $$;
