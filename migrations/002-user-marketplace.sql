CREATE SCHEMA IF NOT EXISTS offer;

CREATE OR REPLACE FUNCTION offer.normalize_search(value TEXT)
RETURNS TEXT
LANGUAGE SQL
IMMUTABLE
PARALLEL SAFE
AS $$
  SELECT replace(
    replace(
      translate(
        lower(coalesce(value, '')),
        'àáâäãåçèéêëìíîïñòóôöõùúûüýÿ',
        'aaaaaaceeeeiiiinooooouuuuyy'
      ),
      'œ', 'oe'
    ),
    'æ', 'ae'
  );
$$;

CREATE TABLE IF NOT EXISTS offer.skills (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name VARCHAR(80) NOT NULL,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS skills_name_lower_unique ON offer.skills (lower(name));

INSERT INTO offer.skills (name) VALUES
  ('Développement web'), ('Frontend'), ('Backend'), ('JavaScript'), ('TypeScript'), ('NestJS'), ('React'),
  ('Design graphique'), ('UI/UX design'), ('Rédaction web'), ('Traduction'), ('Community management'),
  ('Marketing digital'), ('Analyse de données'), ('Support client')
ON CONFLICT DO NOTHING;

ALTER TABLE identity.users ADD COLUMN IF NOT EXISTS avatar_url TEXT;

CREATE TABLE IF NOT EXISTS identity.professional_profiles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES identity.users(id) ON DELETE CASCADE,
  title VARCHAR(80) NOT NULL,
  position SMALLINT NOT NULL DEFAULT 0 CHECK (position >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS professional_profiles_title_lower_unique
  ON identity.professional_profiles (user_id, lower(title));
CREATE INDEX IF NOT EXISTS professional_profiles_user_position_idx
  ON identity.professional_profiles (user_id, position);

CREATE TABLE IF NOT EXISTS identity.user_cvs (
  user_id UUID PRIMARY KEY REFERENCES identity.users(id) ON DELETE CASCADE,
  function_title VARCHAR(120) NOT NULL,
  biography VARCHAR(2000) NOT NULL DEFAULT '',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS identity.cv_experiences (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES identity.user_cvs(user_id) ON DELETE CASCADE,
  name VARCHAR(160) NOT NULL,
  start_month SMALLINT NOT NULL CHECK (start_month BETWEEN 1 AND 12),
  start_year SMALLINT NOT NULL CHECK (start_year BETWEEN 1900 AND 9999),
  end_month SMALLINT CHECK (end_month BETWEEN 1 AND 12),
  end_year SMALLINT CHECK (end_year BETWEEN 1900 AND 9999),
  activity VARCHAR(2000) NOT NULL DEFAULT '',
  position SMALLINT NOT NULL DEFAULT 0 CHECK (position >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK ((end_month IS NULL) = (end_year IS NULL))
);
CREATE INDEX IF NOT EXISTS cv_experiences_user_dates_idx
  ON identity.cv_experiences (user_id, start_year DESC, start_month DESC, position);

CREATE TABLE IF NOT EXISTS identity.cv_skills (
  user_id UUID NOT NULL REFERENCES identity.user_cvs(user_id) ON DELETE CASCADE,
  skill_id UUID NOT NULL REFERENCES offer.skills(id),
  context VARCHAR(120) NOT NULL,
  position SMALLINT NOT NULL DEFAULT 0 CHECK (position >= 0),
  PRIMARY KEY (user_id, skill_id)
);

CREATE TABLE IF NOT EXISTS offer.offers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_user_id UUID NOT NULL REFERENCES identity.users(id),
  name VARCHAR(120) NOT NULL,
  description VARCHAR(5000) NOT NULL DEFAULT '',
  currency CHAR(3) NOT NULL DEFAULT 'XOF',
  budget_min BIGINT NOT NULL CHECK (budget_min > 0),
  budget_max BIGINT NOT NULL CHECK (budget_max > 0),
  status VARCHAR(16) NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published', 'cancelled')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (budget_min < budget_max)
);
CREATE INDEX IF NOT EXISTS offers_owner_created_idx ON offer.offers (owner_user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS offers_public_idx ON offer.offers (created_at DESC) WHERE status = 'published';

CREATE TABLE IF NOT EXISTS offer.tasks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  offer_id UUID NOT NULL REFERENCES offer.offers(id) ON DELETE CASCADE,
  name VARCHAR(120) NOT NULL,
  description VARCHAR(5000) NOT NULL,
  deadline DATE NOT NULL,
  required_level VARCHAR(20) CHECK (required_level IN ('beginner', 'intermediate', 'confirmed', 'expert')),
  currency CHAR(3) NOT NULL DEFAULT 'XOF',
  budget_min BIGINT CHECK (budget_min > 0),
  budget_max BIGINT CHECK (budget_max > 0),
  slots SMALLINT NOT NULL DEFAULT 1 CHECK (slots BETWEEN 1 AND 100),
  status VARCHAR(16) NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published', 'assigned', 'cancelled', 'completed')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK ((budget_min IS NULL AND budget_max IS NULL) OR (budget_min IS NOT NULL AND budget_max IS NOT NULL AND budget_min < budget_max))
);
CREATE UNIQUE INDEX IF NOT EXISTS tasks_offer_name_lower_unique ON offer.tasks (offer_id, lower(name));
CREATE INDEX IF NOT EXISTS tasks_public_deadline_idx ON offer.tasks (deadline, created_at DESC) WHERE status = 'published';

CREATE TABLE IF NOT EXISTS offer.task_skills (
  task_id UUID NOT NULL REFERENCES offer.tasks(id) ON DELETE CASCADE,
  skill_id UUID NOT NULL REFERENCES offer.skills(id),
  PRIMARY KEY (task_id, skill_id)
);

CREATE TABLE IF NOT EXISTS offer.applications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  task_id UUID NOT NULL REFERENCES offer.tasks(id) ON DELETE CASCADE,
  collaborator_id UUID NOT NULL REFERENCES identity.users(id) ON DELETE CASCADE,
  motivation VARCHAR(1000) NOT NULL DEFAULT '',
  status VARCHAR(16) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'withdrawn', 'accepted', 'rejected')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT applications_task_collaborator_unique UNIQUE (task_id, collaborator_id)
);
CREATE INDEX IF NOT EXISTS applications_collaborator_created_idx
  ON offer.applications (collaborator_id, created_at DESC);
CREATE INDEX IF NOT EXISTS applications_task_status_idx
  ON offer.applications (task_id, status, created_at DESC);
