"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = __importDefault(require("express"));
const cors_1 = __importDefault(require("cors"));
const multer_1 = __importDefault(require("multer"));
const sync_1 = require("csv-parse/sync");
const dotenv_1 = __importDefault(require("dotenv"));
const ai_1 = require("./services/ai");
dotenv_1.default.config();
const app = (0, express_1.default)();
const port = process.env.PORT || 5000;
// Enable CORS for frontend app
app.use((0, cors_1.default)({
    origin: '*', // In production, restrict this to the frontend URL
}));
app.use(express_1.default.json({ limit: '10mb' }));
// Set up multer for file upload (in-memory)
const upload = (0, multer_1.default)({
    storage: multer_1.default.memoryStorage(),
    limits: {
        fileSize: 5 * 1024 * 1024, // 5MB limit
    },
});
// Helper to auto-detect delimiter from CSV content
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
// 1. Accept CSV Upload and Parse
app.post('/api/upload-preview', upload.single('file'), (req, res) => {
    try {
        if (!req.file) {
            return res.status(400).json({ error: 'No file uploaded.' });
        }
        const csvText = req.file.buffer.toString('utf-8');
        const delimiter = detectDelimiter(csvText);
        // Parse CSV with relax_column_count to avoid crashing on messy files
        const records = (0, sync_1.parse)(csvText, {
            columns: true,
            delimiter: delimiter,
            skip_empty_lines: true,
            trim: true,
            relax_column_count: true,
            relax_quotes: true,
        });
        return res.json({
            delimiter,
            totalRows: records.length,
            records: records,
        });
    }
    catch (error) {
        console.error('Error parsing CSV:', error);
        return res.status(500).json({ error: `Failed to parse CSV: ${error.message}` });
    }
});
// 2. AI Extraction for a Single Batch
app.post('/api/extract-batch', async (req, res) => {
    try {
        const { records, apiKey } = req.body;
        if (!records || !Array.isArray(records)) {
            return res.status(400).json({ error: 'Records array is required.' });
        }
        if (records.length === 0) {
            return res.json({ leads: [], skipped: [] });
        }
        const rawLeads = await (0, ai_1.extractLeadsBatch)(records, apiKey);
        const successLeads = [];
        const skippedLeads = [];
        rawLeads.forEach((lead, index) => {
            const originalRecord = records[index] || {};
            // Check if email and mobile are both missing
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
            // If date is invalid or missing, default to current time
            if (!dateValid) {
                lead.created_at = new Date().toISOString().replace('T', ' ').substring(0, 19);
            }
            successLeads.push(lead);
        });
        return res.json({
            leads: successLeads,
            skipped: skippedLeads,
        });
    }
    catch (error) {
        console.error('Error in batch extraction:', error);
        return res.status(500).json({ error: `AI Extraction failed: ${error.message}` });
    }
});
// Start the server
app.listen(port, () => {
    console.log(`GrowEasy CRM CSV Importer backend running on port ${port}`);
});
