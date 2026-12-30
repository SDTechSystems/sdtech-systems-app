import { CATALOG_SEED } from "./seed";

export interface Migration {
  id: string;
  statements: string[];
}

const SEED_AT = "2026-11-25T00:00:00.000Z";
const q = (s: string) => `'${s.replace(/'/g, "''")}'`;

const seedCatalog = CATALOG_SEED.map(
  (it, i) =>
    `INSERT OR IGNORE INTO catalog_items (id, service, name, description, price, currency, billing, price_from, active, sort, created_at, updated_at) VALUES (${q(it.id)}, ${q(it.service)}, ${q(it.name)}, ${q(it.description)}, ${it.price}, 'COP', ${q(it.billing)}, ${it.priceFrom ? 1 : 0}, 1, ${i + 1}, ${q(SEED_AT)}, ${q(SEED_AT)})`,
);

export const MIGRATIONS: Migration[] = [
  {
    id: "0001_base",
    statements: [
      `CREATE TABLE IF NOT EXISTS users (email TEXT PRIMARY KEY, role TEXT NOT NULL CHECK(role IN ('owner','collaborator')), name TEXT, created_at TEXT NOT NULL)`,
      `CREATE TABLE IF NOT EXISTS clients (id TEXT PRIMARY KEY, name TEXT NOT NULL, phone TEXT, email TEXT, document TEXT, city TEXT, company TEXT, notes TEXT, search_text TEXT NOT NULL DEFAULT '', archived INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL, updated_at TEXT NOT NULL)`,
      `CREATE TABLE IF NOT EXISTS catalog_items (id TEXT PRIMARY KEY, service TEXT NOT NULL CHECK(service IN ('web','marca','software','general')), name TEXT NOT NULL, description TEXT NOT NULL DEFAULT '', price INTEGER NOT NULL CHECK(price >= 0), currency TEXT NOT NULL DEFAULT 'COP' CHECK(currency IN ('COP','USD')), billing TEXT NOT NULL DEFAULT 'unico' CHECK(billing IN ('unico','mensual','anual')), price_from INTEGER NOT NULL DEFAULT 0, active INTEGER NOT NULL DEFAULT 1, sort INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL, updated_at TEXT NOT NULL)`,
      `CREATE TABLE IF NOT EXISTS activity_log (id TEXT PRIMARY KEY, at TEXT NOT NULL, actor TEXT NOT NULL, entity_type TEXT NOT NULL, entity_id TEXT NOT NULL, action TEXT NOT NULL, detail TEXT)`,
      `CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL)`,
      `CREATE INDEX IF NOT EXISTS idx_clients_archived_name ON clients (archived, name)`,
      `CREATE INDEX IF NOT EXISTS idx_activity_entity ON activity_log (entity_type, entity_id, at)`,
      ...seedCatalog,
    ],
  },
  {
    id: "0002_quotes_projects",
    statements: [
      `CREATE TABLE IF NOT EXISTS counters (name TEXT PRIMARY KEY, value INTEGER NOT NULL)`,
      `INSERT OR IGNORE INTO counters (name, value) VALUES ('quote', 0), ('invoice', 0)`,
      `CREATE TABLE IF NOT EXISTS quotes (id TEXT PRIMARY KEY, number TEXT NOT NULL UNIQUE, client_id TEXT NOT NULL, service TEXT NOT NULL, currency TEXT NOT NULL DEFAULT 'COP', status TEXT NOT NULL CHECK(status IN ('draft','sent','approved','rejected')), advance_percent INTEGER NOT NULL DEFAULT 50, notes TEXT NOT NULL DEFAULT '', conditions TEXT NOT NULL DEFAULT '', issued_at TEXT, valid_until TEXT, approved_at TEXT, approved_by TEXT, approved_name TEXT, client_comment TEXT, owner_note TEXT, approval_snapshot TEXT, project_id TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL)`,
      `CREATE TABLE IF NOT EXISTS quote_items (id TEXT PRIMARY KEY, quote_id TEXT NOT NULL, position INTEGER NOT NULL, title TEXT NOT NULL, detail TEXT NOT NULL DEFAULT '', quantity INTEGER NOT NULL CHECK(quantity >= 1), unit_price INTEGER NOT NULL CHECK(unit_price >= 0), catalog_item_id TEXT)`,
      `CREATE TABLE IF NOT EXISTS projects (id TEXT PRIMARY KEY, client_id TEXT NOT NULL, quote_id TEXT, service TEXT NOT NULL, title TEXT NOT NULL, description TEXT NOT NULL DEFAULT '', status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','paused','delivered','cancelled')), start_date TEXT, due_date TEXT, total INTEGER, currency TEXT, advance_percent INTEGER, delivery_url TEXT, delivery_released INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL, updated_at TEXT NOT NULL)`,
      `CREATE TABLE IF NOT EXISTS phases (id TEXT PRIMARY KEY, project_id TEXT NOT NULL, parent_id TEXT, position INTEGER NOT NULL, name TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','in_progress','done')), due_date TEXT, client_note TEXT, done_at TEXT, created_at TEXT NOT NULL)`,
      `CREATE TABLE IF NOT EXISTS portal_tokens (token TEXT PRIMARY KEY, client_id TEXT NOT NULL, created_at TEXT NOT NULL, revoked_at TEXT)`,
      `CREATE INDEX IF NOT EXISTS idx_quotes_client ON quotes (client_id, created_at)`,
      `CREATE INDEX IF NOT EXISTS idx_quote_items_quote ON quote_items (quote_id, position)`,
      `CREATE INDEX IF NOT EXISTS idx_projects_client ON projects (client_id, status)`,
      `CREATE INDEX IF NOT EXISTS idx_phases_project ON phases (project_id, position)`,
      `CREATE INDEX IF NOT EXISTS idx_portal_tokens_client ON portal_tokens (client_id)`,
    ],
  },
  {
    id: "0003_payments",
    statements: [
      `CREATE TABLE IF NOT EXISTS payment_plans (id TEXT PRIMARY KEY, project_id TEXT NOT NULL, label TEXT NOT NULL, amount INTEGER NOT NULL CHECK(amount > 0), due_date TEXT NOT NULL, paid_at TEXT, created_at TEXT NOT NULL)`,
      `CREATE TABLE IF NOT EXISTS payments (id TEXT PRIMARY KEY, project_id TEXT NOT NULL, plan_id TEXT, amount INTEGER NOT NULL CHECK(amount > 0), paid_on TEXT NOT NULL, method TEXT NOT NULL CHECK(method IN ('nequi','bancolombia','efectivo','breb')), note TEXT, created_at TEXT NOT NULL)`,
      `CREATE INDEX IF NOT EXISTS idx_payment_plans_project ON payment_plans (project_id, due_date)`,
      `CREATE INDEX IF NOT EXISTS idx_payments_project ON payments (project_id, paid_on)`,
    ],
  },
  {
    id: "0004_calendar",
    statements: [
      `CREATE TABLE IF NOT EXISTS oauth_states (state TEXT PRIMARY KEY, created_at TEXT NOT NULL)`,
      `CREATE TABLE IF NOT EXISTS meetings (id TEXT PRIMARY KEY, client_id TEXT NOT NULL, project_id TEXT, title TEXT NOT NULL, start_at TEXT NOT NULL, duration_min INTEGER NOT NULL DEFAULT 30, notes TEXT, invite_client INTEGER NOT NULL DEFAULT 0, google_event_id TEXT, meet_url TEXT, status TEXT NOT NULL DEFAULT 'scheduled' CHECK(status IN ('scheduled','cancelled')), created_at TEXT NOT NULL, updated_at TEXT NOT NULL)`,
      `CREATE TABLE IF NOT EXISTS calendar_links (key TEXT PRIMARY KEY, google_event_id TEXT NOT NULL, signature TEXT NOT NULL, updated_at TEXT NOT NULL)`,
      `CREATE INDEX IF NOT EXISTS idx_meetings_start ON meetings (status, start_at)`,
      `CREATE INDEX IF NOT EXISTS idx_meetings_client ON meetings (client_id, start_at)`,
    ],
  },
  {
    id: "0005_changes",
    statements: [
      `CREATE TABLE IF NOT EXISTS change_requests (id TEXT PRIMARY KEY, project_id TEXT NOT NULL, kind TEXT NOT NULL CHECK(kind IN ('adjustment','cost')), description TEXT NOT NULL, amount INTEGER, status TEXT NOT NULL CHECK(status IN ('pending','approved','rejected','resolved','converted')), requested_by TEXT NOT NULL CHECK(requested_by IN ('client','owner')), decided_by TEXT, approved_name TEXT, client_comment TEXT, snapshot TEXT, source_id TEXT, created_at TEXT NOT NULL, decided_at TEXT)`,
      `CREATE INDEX IF NOT EXISTS idx_change_requests_project ON change_requests (project_id, created_at)`,
    ],
  },
  {
    id: "0006_subscriptions_invoices",
    statements: [
      `CREATE TABLE IF NOT EXISTS subscriptions (id TEXT PRIMARY KEY, client_id TEXT NOT NULL, project_id TEXT, kind TEXT NOT NULL CHECK(kind IN ('hosting','dominio','mantenimiento','soporte','otro')), name TEXT NOT NULL, amount INTEGER NOT NULL CHECK(amount > 0), currency TEXT NOT NULL DEFAULT 'COP' CHECK(currency IN ('COP','USD')), cycle TEXT NOT NULL CHECK(cycle IN ('mensual','anual')), next_due TEXT NOT NULL, provider TEXT, notes TEXT, status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','paused','cancelled')), last_paid_on TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL)`,
      `CREATE INDEX IF NOT EXISTS idx_subscriptions_due ON subscriptions (status, next_due)`,
      `CREATE INDEX IF NOT EXISTS idx_subscriptions_client ON subscriptions (client_id)`,
      `CREATE TABLE IF NOT EXISTS invoices (id TEXT PRIMARY KEY, number TEXT NOT NULL UNIQUE, project_id TEXT NOT NULL, client_id TEXT NOT NULL, issued_at TEXT NOT NULL, currency TEXT NOT NULL, snapshot TEXT NOT NULL, total INTEGER NOT NULL, paid INTEGER NOT NULL, balance INTEGER NOT NULL, verify_code TEXT NOT NULL UNIQUE, voided_at TEXT, created_at TEXT NOT NULL)`,
      `CREATE INDEX IF NOT EXISTS idx_invoices_project ON invoices (project_id)`,
      `CREATE INDEX IF NOT EXISTS idx_invoices_client ON invoices (client_id)`,
    ],
  },
  {
    id: "0007_billing_drive",
    statements: [
      `CREATE TABLE payments_new (id TEXT PRIMARY KEY, project_id TEXT NOT NULL, plan_id TEXT, amount INTEGER NOT NULL CHECK(amount > 0), paid_on TEXT NOT NULL, method TEXT NOT NULL, note TEXT, created_at TEXT NOT NULL, collection_id TEXT)`,
      `INSERT INTO payments_new SELECT id, project_id, plan_id, amount, paid_on, method, note, created_at, NULL FROM payments`,
      `DROP TABLE payments`,
      `ALTER TABLE payments_new RENAME TO payments`,
      `CREATE INDEX IF NOT EXISTS idx_payments_project ON payments (project_id, paid_on)`,
      `CREATE INDEX IF NOT EXISTS idx_payments_collection ON payments (collection_id)`,
      `INSERT OR IGNORE INTO counters (name, value) VALUES ('collection', 0), ('receipt', 0)`,
      `CREATE TABLE IF NOT EXISTS collections (id TEXT PRIMARY KEY, number TEXT NOT NULL UNIQUE, project_id TEXT NOT NULL, client_id TEXT NOT NULL, issued_at TEXT NOT NULL, currency TEXT NOT NULL, total INTEGER NOT NULL CHECK(total > 0), due_date TEXT, own_plan_id TEXT, snapshot TEXT NOT NULL, drive_file_id TEXT, voided_at TEXT, created_at TEXT NOT NULL)`,
      `CREATE TABLE IF NOT EXISTS collection_plans (collection_id TEXT NOT NULL, plan_id TEXT NOT NULL, PRIMARY KEY (collection_id, plan_id))`,
      `CREATE INDEX IF NOT EXISTS idx_collections_project ON collections (project_id)`,
      `CREATE INDEX IF NOT EXISTS idx_collections_client ON collections (client_id)`,
      `ALTER TABLE invoices ADD COLUMN collection_id TEXT`,
      `ALTER TABLE invoices ADD COLUMN drive_file_id TEXT`,
      `ALTER TABLE clients ADD COLUMN drive_folder_id TEXT`,
      `ALTER TABLE projects ADD COLUMN drive_folder_id TEXT`,
      `ALTER TABLE quotes ADD COLUMN drive_file_id TEXT`,
      `CREATE TABLE IF NOT EXISTS project_files (id TEXT PRIMARY KEY, project_id TEXT NOT NULL, drive_file_id TEXT NOT NULL, name TEXT NOT NULL, size INTEGER, created_at TEXT NOT NULL)`,
      `CREATE UNIQUE INDEX IF NOT EXISTS idx_project_files_file ON project_files (project_id, drive_file_id)`,
      // Lo que la cuenta le sumó al total base del proyecto, para poder restarlo al anularla; y si la base estaba vacía.
      `ALTER TABLE collections ADD COLUMN total_delta INTEGER NOT NULL DEFAULT 0`,
      `ALTER TABLE collections ADD COLUMN total_from_null INTEGER NOT NULL DEFAULT 0`,
    ],
  },
  {
    id: "0008_client_apps",
    statements: [
      // Apps instaladas a clientes (EasyDrink, SD Tech Imports…) con su licencia de actualizaciones.
      `CREATE TABLE IF NOT EXISTS apps (id TEXT PRIMARY KEY, client_id TEXT NOT NULL, name TEXT NOT NULL, kind TEXT NOT NULL CHECK(kind IN ('easydrink','imports','otro')), url TEXT, color TEXT, plan TEXT NOT NULL DEFAULT '', price INTEGER, license_start TEXT NOT NULL, updates_until TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','paused','archived')), notes TEXT, app_key TEXT NOT NULL UNIQUE, last_ping_at TEXT, last_ping_ok INTEGER, created_at TEXT NOT NULL, updated_at TEXT NOT NULL)`,
      `CREATE INDEX IF NOT EXISTS idx_apps_client ON apps (client_id)`,
      // Cada dispositivo que abre la app reporta su versión y sus copias de seguridad (nada de ventas).
      `CREATE TABLE IF NOT EXISTS app_devices (app_id TEXT NOT NULL, device_id TEXT NOT NULL, version TEXT NOT NULL, store_name TEXT, first_seen_at TEXT NOT NULL, last_seen_at TEXT NOT NULL, last_backup_at TEXT, last_cloud_backup_at TEXT, PRIMARY KEY (app_id, device_id))`,
      `CREATE TABLE IF NOT EXISTS app_releases (id TEXT PRIMARY KEY, version TEXT NOT NULL, title TEXT NOT NULL, body TEXT NOT NULL, audience TEXT NOT NULL CHECK(audience IN ('all','easydrink','imports','apps')), app_ids TEXT NOT NULL DEFAULT '[]', published_at TEXT NOT NULL, created_at TEXT NOT NULL)`,
      `CREATE INDEX IF NOT EXISTS idx_app_releases_published ON app_releases (published_at)`,
    ],
  },
  {
    id: "0009_app_cloud",
    statements: [
      // Copia en la nube por app. Las apps ya registradas quedan «own» (sin vencimiento); las nuevas, «plan».
      `ALTER TABLE apps ADD COLUMN cloud_mode TEXT NOT NULL DEFAULT 'own' CHECK(cloud_mode IN ('own','plan'))`,
      `ALTER TABLE apps ADD COLUMN cloud_until TEXT`,
    ],
  },
  {
    id: "0010_phase_started_by",
    statements: [
      // Fase que dejó esta «en curso» sola al completarse. Si esa fase se desmarca, esta vuelve a pendiente.
      `ALTER TABLE phases ADD COLUMN started_by TEXT`,
    ],
  },
  {
    id: "0011_access_codes",
    statements: [
      // Códigos de verificadores de AuditorTech y los teléfonos que los usan (device_id es un número al azar de la app).
      `CREATE TABLE IF NOT EXISTS access_codes (id TEXT PRIMARY KEY, code TEXT NOT NULL UNIQUE, name TEXT NOT NULL, max_devices INTEGER NOT NULL CHECK(max_devices >= 1), expires_on TEXT, turned_off INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL)`,
      `CREATE TABLE IF NOT EXISTS access_code_devices (id TEXT PRIMARY KEY, code_id TEXT NOT NULL, device_id TEXT NOT NULL, version TEXT, first_seen_at TEXT NOT NULL, last_seen_at TEXT NOT NULL, UNIQUE (code_id, device_id))`,
    ],
  },
];
