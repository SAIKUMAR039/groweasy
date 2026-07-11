"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const fs_1 = __importDefault(require("fs"));
const path_1 = __importDefault(require("path"));
const sync_1 = require("csv-parse/sync");
const dotenv_1 = __importDefault(require("dotenv"));
const ai_1 = require("./services/ai");
dotenv_1.default.config();
function detectDelimiter(text) {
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
async function testCSVFile(filename) {
    console.log(`\n==================================================`);
    console.log(`TESTING FILE: ${filename}`);
    console.log(`==================================================`);
    const filePath = path_1.default.join(__dirname, '../../test_files', filename);
    if (!fs_1.default.existsSync(filePath)) {
        console.error(`Error: File not found at ${filePath}`);
        return;
    }
    const csvText = fs_1.default.readFileSync(filePath, 'utf-8');
    const delimiter = detectDelimiter(csvText);
    console.log(`Detected Delimiter: "${delimiter}"`);
    const records = (0, sync_1.parse)(csvText, {
        columns: true,
        delimiter: delimiter,
        skip_empty_lines: true,
        trim: true,
        relax_column_count: true,
        relax_quotes: true,
    });
    console.log(`Parsed ${records.length} raw records from CSV.`);
    console.log(`Raw records preview:`, JSON.stringify(records.slice(0, 2), null, 2));
    console.log(`\nSending to Gemini AI mapping service...`);
    try {
        const rawLeads = await (0, ai_1.extractLeadsBatch)(records);
        console.log(`Gemini mapped ${rawLeads.length} leads.`);
        const successLeads = [];
        const skippedLeads = [];
        rawLeads.forEach((lead, index) => {
            const originalRecord = records[index] || {};
            const hasEmail = lead.email && lead.email.trim() !== '';
            const hasMobile = lead.mobile_without_country_code && lead.mobile_without_country_code.trim() !== '';
            if (!hasEmail && !hasMobile) {
                skippedLeads.push({
                    record: originalRecord,
                    reason: 'Missing both email and mobile number',
                });
                return;
            }
            // Check date validity
            let dateValid = false;
            if (lead.created_at) {
                const parsedDate = new Date(lead.created_at);
                dateValid = !isNaN(parsedDate.getTime());
            }
            if (!dateValid) {
                lead.created_at = new Date().toISOString().replace('T', ' ').substring(0, 19);
            }
            successLeads.push(lead);
        });
        console.log(`\nSUCCESSFULLY MAPPED LEADS (${successLeads.length}):`);
        console.log(JSON.stringify(successLeads, null, 2));
        console.log(`\nSKIPPED LEADS (${skippedLeads.length}):`);
        console.log(JSON.stringify(skippedLeads, null, 2));
    }
    catch (error) {
        console.error(`AI Extraction Failed for ${filename}:`, error.message);
    }
}
async function runAllTests() {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
        console.error('Error: GEMINI_API_KEY environment variable is not defined.');
        process.exit(1);
    }
    try {
        await testCSVFile('facebook_leads.csv');
        console.log('Waiting 5 seconds to respect rate limits...');
        await new Promise(resolve => setTimeout(resolve, 5000));
        await testCSVFile('google_ads.csv');
        console.log('Waiting 5 seconds to respect rate limits...');
        await new Promise(resolve => setTimeout(resolve, 5000));
        await testCSVFile('messy_manual.csv');
        console.log('Waiting 5 seconds to respect rate limits...');
        await new Promise(resolve => setTimeout(resolve, 5000));
        await testCSVFile('invalid_leads.csv');
        console.log(`\n==================================================`);
        console.log(`ALL TESTS COMPLETED`);
        console.log(`==================================================`);
    }
    catch (err) {
        console.error('Error running test suite:', err);
    }
}
runAllTests();
