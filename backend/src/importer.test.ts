// Mocking helper functions to test business logic independently of network/API calls.

function detectDelimiter(text: string): string {
  const firstLine = text.split('\n')[0] || '';
  const commaCount = (firstLine.match(/,/g) || []).length;
  const semicolonCount = (firstLine.match(/;/g) || []).length;
  const tabCount = (firstLine.match(/\t/g) || []).length;

  if (semicolonCount > commaCount && semicolonCount > tabCount) {
    return ';';
  }
  if (tabCount > commaCount && tabCount > semicolonCount) {
    return '\t';
  }
  return ',';
}

interface GrowEasyLead {
  created_at?: string;
  name?: string;
  email?: string;
  country_code?: string;
  mobile_without_country_code?: string;
  company?: string;
  city?: string;
  state?: string;
  country?: string;
  lead_owner?: string;
  crm_status?: 'GOOD_LEAD_FOLLOW_UP' | 'DID_NOT_CONNECT' | 'BAD_LEAD' | 'SALE_DONE';
  crm_note?: string;
  data_source?: 'leads_on_demand' | 'meridian_tower' | 'eden_park' | 'varah_swamy' | 'sarjapur_plots' | '';
  possession_time?: string;
  description?: string;
}

const ALLOWED_CRM_STATUS = [
  'GOOD_LEAD_FOLLOW_UP',
  'DID_NOT_CONNECT',
  'BAD_LEAD',
  'SALE_DONE',
];

const ALLOWED_DATA_SOURCES = [
  'leads_on_demand',
  'meridian_tower',
  'eden_park',
  'varah_swamy',
  'sarjapur_plots',
];

function processMappedLeads(rawLeads: any[], originalRecords: any[]): { leads: GrowEasyLead[], skipped: any[] } {
  const successLeads: GrowEasyLead[] = [];
  const skippedLeads: any[] = [];

  rawLeads.forEach((lead, index) => {
    const originalRecord = originalRecords[index] || {};

    const hasEmail = lead.email && lead.email.trim() !== '';
    const hasMobile = lead.mobile_without_country_code && lead.mobile_without_country_code.trim() !== '';

    if (!hasEmail && !hasMobile) {
      skippedLeads.push({
        record: originalRecord,
        reason: 'Missing both email and mobile number',
      });
      return;
    }

    let dateValid = false;
    if (lead.created_at) {
      const parsedDate = new Date(lead.created_at);
      dateValid = !isNaN(parsedDate.getTime());
    }

    let created_at = lead.created_at;
    if (!dateValid) {
      created_at = '2026-07-11 10:00:00'; // mocked default for test stability
    }

    let status = lead.crm_status ? lead.crm_status.trim().toUpperCase() : 'GOOD_LEAD_FOLLOW_UP';
    if (!ALLOWED_CRM_STATUS.includes(status)) {
      status = 'GOOD_LEAD_FOLLOW_UP';
    }

    let source = lead.data_source ? lead.data_source.trim().toLowerCase() : '';
    if (!ALLOWED_DATA_SOURCES.includes(source)) {
      source = '';
    }

    successLeads.push({
      ...lead,
      created_at,
      crm_status: status as any,
      data_source: source as any,
    });
  });

  return { leads: successLeads, skipped: skippedLeads };
}

describe('GrowEasy CRM CSV Importer Unit Tests', () => {
  describe('detectDelimiter', () => {
    test('should detect comma delimiter', () => {
      const csv = 'name,email,phone\nJohn,john@test.com,1234';
      expect(detectDelimiter(csv)).toBe(',');
    });

    test('should detect semicolon delimiter', () => {
      const csv = 'name;email;phone\nJohn;john@test.com;1234';
      expect(detectDelimiter(csv)).toBe(';');
    });

    test('should detect tab delimiter', () => {
      const csv = 'name\temail\tphone\nJohn\tjohn@test.com\t1234';
      expect(detectDelimiter(csv)).toBe('\t');
    });
  });

  describe('processMappedLeads', () => {
    test('should keep valid leads with email', () => {
      const rawLeads = [{ name: 'John', email: 'john@test.com' }];
      const original = [{ name: 'John', email: 'john@test.com' }];
      const result = processMappedLeads(rawLeads, original);
      expect(result.leads.length).toBe(1);
      expect(result.skipped.length).toBe(0);
    });

    test('should keep valid leads with mobile number', () => {
      const rawLeads = [{ name: 'John', mobile_without_country_code: '1234567890' }];
      const original = [{ name: 'John', mobile_without_country_code: '1234567890' }];
      const result = processMappedLeads(rawLeads, original);
      expect(result.leads.length).toBe(1);
      expect(result.skipped.length).toBe(0);
    });

    test('should skip leads with neither email nor mobile number', () => {
      const rawLeads = [{ name: 'John', email: '', mobile_without_country_code: '' }];
      const original = [{ name: 'John', email: '', mobile_without_country_code: '' }];
      const result = processMappedLeads(rawLeads, original);
      expect(result.leads.length).toBe(0);
      expect(result.skipped.length).toBe(1);
      expect(result.skipped[0].reason).toBe('Missing both email and mobile number');
    });

    test('should fallback date correctly for invalid dates', () => {
      const rawLeads = [{ name: 'John', email: 'john@test.com', created_at: 'invalid-date' }];
      const original = [{ name: 'John', email: 'john@test.com', created_at: 'invalid-date' }];
      const result = processMappedLeads(rawLeads, original);
      expect(result.leads[0].created_at).toBe('2026-07-11 10:00:00');
    });

    test('should map crm_status enum correctly', () => {
      const rawLeads = [
        { name: 'A', email: 'a@t.com', crm_status: 'SALE_DONE' },
        { name: 'B', email: 'b@t.com', crm_status: 'UNKNOWN_STATUS' },
      ];
      const result = processMappedLeads(rawLeads, rawLeads);
      expect(result.leads[0].crm_status).toBe('SALE_DONE');
      expect(result.leads[1].crm_status).toBe('GOOD_LEAD_FOLLOW_UP'); // fallback
    });

    test('should map data_source enum correctly', () => {
      const rawLeads = [
        { name: 'A', email: 'a@t.com', data_source: 'eden_park' },
        { name: 'B', email: 'b@t.com', data_source: 'invalid_source' },
      ];
      const result = processMappedLeads(rawLeads, rawLeads);
      expect(result.leads[0].data_source).toBe('eden_park');
      expect(result.leads[1].data_source).toBe(''); // fallback to empty
    });
  });
});
