-- AuditLens AI — Initial Schema Migration (V001)
-- PostgreSQL / Flyway

CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- Users
CREATE TYPE user_role AS ENUM ('auditor', 'senior_auditor', 'partner', 'admin');

CREATE TABLE users (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    email VARCHAR(255) UNIQUE NOT NULL,
    hashed_password VARCHAR(255) NOT NULL,
    full_name VARCHAR(200) NOT NULL,
    role user_role NOT NULL DEFAULT 'auditor',
    firm_name VARCHAR(200) NOT NULL DEFAULT '',
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX ix_users_email ON users(email);

-- Engagements
CREATE TYPE engagement_status AS ENUM ('planning', 'fieldwork', 'review', 'completed', 'archived');

CREATE TABLE engagements (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    lead_auditor_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    client_name VARCHAR(300) NOT NULL,
    client_industry VARCHAR(100) NOT NULL DEFAULT '',
    fiscal_year_end DATE NOT NULL,
    engagement_type VARCHAR(100) NOT NULL DEFAULT 'Financial Audit',
    status engagement_status NOT NULL DEFAULT 'planning',
    materiality_threshold NUMERIC(18,2) NOT NULL DEFAULT 0,
    performance_materiality NUMERIC(18,2) NOT NULL DEFAULT 0,
    pcaob_compliant BOOLEAN NOT NULL DEFAULT TRUE,
    description TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX ix_engagements_lead_auditor ON engagements(lead_auditor_id);
CREATE INDEX ix_engagements_status ON engagements(status);

-- Journal Entries
CREATE TABLE journal_entries (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    engagement_id UUID NOT NULL REFERENCES engagements(id) ON DELETE CASCADE,
    je_number VARCHAR(100) NOT NULL,
    posting_date DATE NOT NULL,
    effective_date DATE,
    period VARCHAR(20) NOT NULL,
    account_code VARCHAR(50) NOT NULL,
    account_name VARCHAR(300) NOT NULL,
    debit_amount NUMERIC(18,2) NOT NULL DEFAULT 0,
    credit_amount NUMERIC(18,2) NOT NULL DEFAULT 0,
    description TEXT NOT NULL DEFAULT '',
    prepared_by VARCHAR(200) NOT NULL DEFAULT '',
    approved_by VARCHAR(200),
    source_system VARCHAR(100) NOT NULL DEFAULT 'Manual',
    document_ref VARCHAR(200),
    cost_center VARCHAR(100),
    is_reversing BOOLEAN NOT NULL DEFAULT FALSE,
    is_late_period BOOLEAN NOT NULL DEFAULT FALSE,
    posted_after_hours BOOLEAN NOT NULL DEFAULT FALSE,
    weekend_posting BOOLEAN NOT NULL DEFAULT FALSE,
    anomaly_score INTEGER,
    es_indexed BOOLEAN NOT NULL DEFAULT FALSE,
    raw_row JSONB,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX ix_je_engagement_id ON journal_entries(engagement_id);
CREATE INDEX ix_je_posting_date ON journal_entries(posting_date);
CREATE INDEX ix_je_account_code ON journal_entries(account_code);
CREATE INDEX ix_je_engagement_period ON journal_entries(engagement_id, period);
CREATE INDEX ix_je_anomaly_score ON journal_entries(anomaly_score DESC NULLS LAST);

-- Anomaly Flags
CREATE TYPE anomaly_type AS ENUM (
    'round_amount', 'weekend_posting', 'after_hours', 'no_document_ref',
    'statistical_outlier', 'vague_description', 'management_override',
    'late_period', 'benford_violation', 'duplicate_payment', 'split_payment',
    'related_party', 'custom'
);

CREATE TYPE risk_level AS ENUM ('low', 'medium', 'high');

CREATE TABLE anomaly_flags (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    journal_entry_id UUID NOT NULL REFERENCES journal_entries(id) ON DELETE CASCADE,
    engagement_id UUID NOT NULL REFERENCES engagements(id) ON DELETE CASCADE,
    anomaly_type anomaly_type NOT NULL,
    risk_level risk_level NOT NULL,
    score INTEGER NOT NULL,
    explanation TEXT NOT NULL,
    gpt_narrative TEXT,
    reviewed_by VARCHAR(200),
    is_resolved INTEGER NOT NULL DEFAULT 0,
    resolution_note TEXT,
    metadata JSONB,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX ix_anomaly_flags_je ON anomaly_flags(journal_entry_id);
CREATE INDEX ix_anomaly_flags_engagement ON anomaly_flags(engagement_id);
CREATE INDEX ix_anomaly_flags_risk ON anomaly_flags(risk_level);

-- Audit Samples
CREATE TYPE sampling_method AS ENUM ('mus', 'random', 'stratified', 'haphazard');

CREATE TABLE audit_samples (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    engagement_id UUID NOT NULL REFERENCES engagements(id) ON DELETE CASCADE,
    name VARCHAR(300) NOT NULL,
    sampling_method sampling_method NOT NULL,
    confidence_level VARCHAR(5) NOT NULL DEFAULT '95',
    population_size INTEGER NOT NULL,
    population_value NUMERIC(18,2) NOT NULL DEFAULT 0,
    sample_size INTEGER NOT NULL,
    tolerable_misstatement NUMERIC(18,2) NOT NULL,
    expected_misstatement NUMERIC(18,2) NOT NULL DEFAULT 0,
    sampled_je_ids JSONB,
    workpaper_ref VARCHAR(100),
    notes TEXT,
    created_by_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Reconciliation Items
CREATE TYPE reconciliation_status AS ENUM ('matched', 'discrepancy', 'under_review', 'cleared');

CREATE TABLE reconciliation_items (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    engagement_id UUID NOT NULL REFERENCES engagements(id) ON DELETE CASCADE,
    account_code VARCHAR(50) NOT NULL,
    account_name VARCHAR(300) NOT NULL,
    period VARCHAR(20) NOT NULL,
    gl_balance NUMERIC(18,2) NOT NULL,
    subledger_balance NUMERIC(18,2),
    bank_balance NUMERIC(18,2),
    variance NUMERIC(18,2) NOT NULL DEFAULT 0,
    status reconciliation_status NOT NULL DEFAULT 'under_review',
    is_material_flag VARCHAR(5) NOT NULL DEFAULT 'false',
    gpt_narrative TEXT,
    resolution_note TEXT,
    items JSONB,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX ix_recon_engagement ON reconciliation_items(engagement_id);

-- Control Tests
CREATE TABLE control_tests (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    engagement_id UUID NOT NULL REFERENCES engagements(id) ON DELETE CASCADE,
    control_id VARCHAR(100) NOT NULL,
    control_description TEXT NOT NULL,
    process_area VARCHAR(200) NOT NULL,
    control_owner VARCHAR(200) NOT NULL,
    test_procedure TEXT NOT NULL,
    sample_size INTEGER NOT NULL DEFAULT 0,
    exceptions_found INTEGER NOT NULL DEFAULT 0,
    effectiveness VARCHAR(20) NOT NULL DEFAULT 'not_tested',
    deficiency_type VARCHAR(30) NOT NULL DEFAULT 'none',
    pcaob_standard VARCHAR(50) NOT NULL DEFAULT 'AS 2201',
    is_escalated VARCHAR(5) NOT NULL DEFAULT 'false',
    evidence JSONB,
    auditor_notes TEXT,
    tested_by_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Workpapers
CREATE TABLE workpapers (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    engagement_id UUID NOT NULL REFERENCES engagements(id) ON DELETE CASCADE,
    reference VARCHAR(100) NOT NULL,
    title VARCHAR(500) NOT NULL,
    workpaper_type VARCHAR(50) NOT NULL DEFAULT 'custom',
    pcaob_standard VARCHAR(100) NOT NULL DEFAULT 'AS 1215',
    content TEXT NOT NULL DEFAULT '',
    gpt_narrative TEXT,
    status VARCHAR(20) NOT NULL DEFAULT 'draft',
    prepared_by_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    reviewed_by_id UUID REFERENCES users(id) ON DELETE SET NULL,
    digital_signature TEXT,
    sha256_hash VARCHAR(64),
    signed_at TIMESTAMPTZ,
    metadata JSONB,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX ix_workpapers_engagement ON workpapers(engagement_id);

-- Interviews
CREATE TABLE interviews (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    engagement_id UUID NOT NULL REFERENCES engagements(id) ON DELETE CASCADE,
    interviewee_name VARCHAR(200) NOT NULL,
    interviewee_title VARCHAR(200) NOT NULL DEFAULT '',
    interviewer_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    audio_filename VARCHAR(500),
    duration_seconds VARCHAR(20),
    transcript TEXT,
    diarization JSONB,
    gpt_summary TEXT,
    follow_up_items JSONB,
    status VARCHAR(20) NOT NULL DEFAULT 'pending',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Related Parties
CREATE TABLE related_parties (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    engagement_id UUID NOT NULL REFERENCES engagements(id) ON DELETE CASCADE,
    entity_name VARCHAR(300) NOT NULL,
    relationship_type VARCHAR(100) NOT NULL,
    transaction_description TEXT NOT NULL DEFAULT '',
    transaction_amount NUMERIC(18,2) NOT NULL DEFAULT 0,
    account_codes JSONB,
    matched_je_ids JSONB,
    levenshtein_score NUMERIC(5,4),
    gpt_confirmation TEXT,
    asc850_ok VARCHAR(5) NOT NULL DEFAULT 'false',
    disclosure_req VARCHAR(5) NOT NULL DEFAULT 'true',
    network_graph_data JSONB,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Audit Trail Events (immutable)
CREATE TABLE audit_trail_events (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    engagement_id UUID REFERENCES engagements(id) ON DELETE SET NULL,
    user_id UUID REFERENCES users(id) ON DELETE SET NULL,
    action VARCHAR(200) NOT NULL,
    resource_type VARCHAR(100) NOT NULL,
    resource_id VARCHAR(200),
    detail JSONB,
    ip_address VARCHAR(50),
    user_agent VARCHAR(500),
    sha256_hash VARCHAR(64),
    previous_hash VARCHAR(64),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX ix_audit_trail_engagement ON audit_trail_events(engagement_id);
CREATE INDEX ix_audit_trail_action ON audit_trail_events(action);
CREATE INDEX ix_audit_trail_created ON audit_trail_events(created_at);

-- Updated at trigger
CREATE OR REPLACE FUNCTION update_updated_at()
RETURNS TRIGGER AS $$
BEGIN NEW.updated_at = NOW(); RETURN NEW; END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_users_updated BEFORE UPDATE ON users FOR EACH ROW EXECUTE FUNCTION update_updated_at();
CREATE TRIGGER trg_engagements_updated BEFORE UPDATE ON engagements FOR EACH ROW EXECUTE FUNCTION update_updated_at();
CREATE TRIGGER trg_anomaly_flags_updated BEFORE UPDATE ON anomaly_flags FOR EACH ROW EXECUTE FUNCTION update_updated_at();
CREATE TRIGGER trg_reconciliation_updated BEFORE UPDATE ON reconciliation_items FOR EACH ROW EXECUTE FUNCTION update_updated_at();
CREATE TRIGGER trg_workpapers_updated BEFORE UPDATE ON workpapers FOR EACH ROW EXECUTE FUNCTION update_updated_at();
CREATE TRIGGER trg_interviews_updated BEFORE UPDATE ON interviews FOR EACH ROW EXECUTE FUNCTION update_updated_at();
