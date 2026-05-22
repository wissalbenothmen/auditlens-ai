export interface User {
  id: string;
  email: string;
  full_name: string;
  firm_name: string;
  role: string;
  is_active: boolean;
}

export interface Engagement {
  id: string;
  client_name: string;
  client_industry: string;
  fiscal_year_end: string;
  engagement_type: string;
  status: 'planning' | 'fieldwork' | 'review' | 'completed' | 'archived';
  materiality_threshold: number;
  performance_materiality: number;
  pcaob_compliant: boolean;
  description?: string;
  lead_auditor_id: string;
  created_at: string;
}

export interface JournalEntry {
  id: string;
  engagement_id: string;
  je_number: string;
  posting_date: string;
  period: string;
  account_code: string;
  account_name: string;
  debit_amount: number;
  credit_amount: number;
  description: string;
  prepared_by: string;
  approved_by?: string;
  source_system: string;
  document_ref?: string;
  anomaly_score?: number;
  weekend_posting: boolean;
  is_late_period: boolean;
  created_at: string;
}

export interface AnomalyFlag {
  id: string;
  journal_entry_id: string;
  anomaly_type: string;
  risk_level: 'low' | 'medium' | 'high';
  score: number;
  explanation: string;
  gpt_narrative?: string;
  is_resolved: boolean;
}

export interface AuditSample {
  id: string;
  engagement_id: string;
  name: string;
  sampling_method: string;
  confidence_level: string;
  population_size: number;
  population_value: number;
  sample_size: number;
  tolerable_misstatement: number;
  expected_misstatement: number;
  sampled_je_ids?: string[];
  workpaper_ref?: string;
  notes?: string;
  created_at: string;
}

export interface Workpaper {
  id: string;
  engagement_id: string;
  reference: string;
  title: string;
  workpaper_type: string;
  pcaob_standard: string;
  content: string;
  gpt_narrative?: string;
  status: string;
  sha256_hash?: string;
  signed_at?: string;
  prepared_by_id: string;
  created_at: string;
}

export interface ReconciliationItem {
  id: string;
  engagement_id: string;
  account_code: string;
  account_name: string;
  period: string;
  gl_balance: number;
  subledger_balance?: number;
  bank_balance?: number;
  variance: number;
  status: string;
  is_material: boolean;
  gpt_narrative?: string;
  resolution_note?: string;
  created_at: string;
}

export interface Interview {
  id: string;
  engagement_id: string;
  interviewee_name: string;
  interviewee_title: string;
  status: string;
  transcript?: string;
  gpt_summary?: string;
  follow_up_items?: string[];
  created_at: string;
}

export interface BenfordResult {
  n: number;
  sufficient_data: boolean;
  chi_square: number | null;
  p_value: number | null;
  deviates: boolean;
  digit_distribution: Record<string, { observed: number; expected: number; deviation: number }>;
}

export interface AuditTrailEvent {
  id: string;
  action: string;
  resource_type: string;
  resource_id?: string;
  user_id?: string;
  user_name?: string;
  engagement_id?: string;
  sha256_hash?: string;
  created_at: string;
}
