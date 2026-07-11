"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.extractLeadsBatch = extractLeadsBatch;
const dotenv_1 = __importDefault(require("dotenv"));
dotenv_1.default.config();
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
async function extractLeadsBatch(records, customApiKey) {
    const apiKey = customApiKey || process.env.GEMINI_API_KEY;
    if (!apiKey) {
        throw new Error('GEMINI_API_KEY environment variable is not defined, and no custom API key was provided.');
    }
    const prompt = `
You are an expert CRM Data Extractor for GrowEasy CRM.
Your task is to analyze a batch of arbitrary records (which come from various CSV exports with different layouts, column names, and structures) and map/extract them into the GrowEasy CRM format.

Target GrowEasy CRM Format:
1. created_at (string): Lead creation date. Convert the date into a standard format that can be parsed by new Date(created_at) in JavaScript (e.g. "YYYY-MM-DD HH:mm:ss" or ISO 8601).
2. name (string): Lead's name.
3. email (string): Primary email address. If multiple emails exist in the row, put the first here, and append the rest to crm_note.
4. country_code (string): Country calling code (e.g. "+91", "+1").
5. mobile_without_country_code (string): Mobile number without the country code. If multiple numbers exist, put the first here, and append the rest to crm_note.
6. company (string): Company name.
7. city (string): City.
8. state (string): State.
9. country (string): Country.
10. lead_owner (string): Lead owner email or name.
11. crm_status (string): Lead status. Must be EXACTLY one of: "GOOD_LEAD_FOLLOW_UP", "DID_NOT_CONNECT", "BAD_LEAD", "SALE_DONE". Map the closest meaning if not exact.
12. crm_note (string): Notes, remarks, follow-up comments, extra emails, extra phone numbers, or any other useful info that doesn't fit into other fields.
13. data_source (string): Source of lead. Must be EXACTLY one of: "leads_on_demand", "meridian_tower", "eden_park", "varah_swamy", "sarjapur_plots". If none of these match confidently, leave it empty.
14. possession_time (string): Property possession time/timeline.
15. description (string): Additional description.

Processing Rules:
- If a record has multiple emails or mobile numbers, extract the first into the respective primary field, and append all others clearly into the crm_note.
- If a record contains notes/remarks, combine them with other extra fields in crm_note.
- Clean up phone numbers to extract country_code (e.g., "+91", "+1") separately from mobile_without_country_code.
- Return valid JSON in the specified schema format.

Here is the JSON representation of the batch of raw records to map:
${JSON.stringify(records, null, 2)}

Provide the output in a JSON object with a single root key "leads" containing an array of mapped lead objects matching the target schema.
`;
    const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.1-flash-lite:generateContent?key=${apiKey}`;
    const payload = {
        contents: [
            {
                parts: [
                    {
                        text: prompt,
                    },
                ],
            },
        ],
        generationConfig: {
            responseMimeType: 'application/json',
            responseSchema: {
                type: 'OBJECT',
                properties: {
                    leads: {
                        type: 'ARRAY',
                        items: {
                            type: 'OBJECT',
                            properties: {
                                created_at: { type: 'STRING' },
                                name: { type: 'STRING' },
                                email: { type: 'STRING' },
                                country_code: { type: 'STRING' },
                                mobile_without_country_code: { type: 'STRING' },
                                company: { type: 'STRING' },
                                city: { type: 'STRING' },
                                state: { type: 'STRING' },
                                country: { type: 'STRING' },
                                lead_owner: { type: 'STRING' },
                                crm_status: { type: 'STRING' },
                                crm_note: { type: 'STRING' },
                                data_source: { type: 'STRING' },
                                possession_time: { type: 'STRING' },
                                description: { type: 'STRING' },
                            },
                        },
                    },
                },
                required: ['leads'],
            },
        },
    };
    const response = await fetch(url, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
    });
    if (!response.ok) {
        const errorText = await response.text();
        throw new Error(`Gemini API Error (HTTP ${response.status}): ${errorText}`);
    }
    const result = await response.json();
    const text = result?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!text) {
        throw new Error('Gemini API returned an empty response.');
    }
    let parsed;
    try {
        parsed = JSON.parse(text);
    }
    catch (err) {
        throw new Error(`Failed to parse Gemini response as JSON: ${text}`);
    }
    if (!parsed.leads || !Array.isArray(parsed.leads)) {
        throw new Error('Invalid JSON format returned by Gemini: "leads" array not found.');
    }
    // Validate and post-process status, data_source, etc.
    return parsed.leads.map((lead) => {
        // Standardize crm_status
        let status = lead.crm_status ? lead.crm_status.trim().toUpperCase() : 'GOOD_LEAD_FOLLOW_UP';
        if (!ALLOWED_CRM_STATUS.includes(status)) {
            status = 'GOOD_LEAD_FOLLOW_UP';
        }
        // Standardize data_source
        let source = lead.data_source ? lead.data_source.trim().toLowerCase() : '';
        if (!ALLOWED_DATA_SOURCES.includes(source)) {
            source = '';
        }
        return {
            ...lead,
            crm_status: status,
            data_source: source,
        };
    });
}
