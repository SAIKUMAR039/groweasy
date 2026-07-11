import fs from 'fs';
import path from 'path';
import { parse } from 'csv-parse/sync';
import dotenv from 'dotenv';
import { extractLeadsBatch } from './services/ai';

dotenv.config();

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

async function testCSVFile(filename: string) {
  console.log(`\n==================================================`);
  console.log(`TESTING FILE: ${filename}`);
  console.log(`==================================================`);

  const filePath = path.join(__dirname, '../../test_files', filename);
  if (!fs.existsSync(filePath)) {
    console.error(`Error: File not found at ${filePath}`);
    return;
  }

  const csvText = fs.readFileSync(filePath, 'utf-8');
  const delimiter = detectDelimiter(csvText);
  console.log(`Detected Delimiter: "${delimiter}"`);

  const records = parse(csvText, {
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
    const rawLeads = await extractLeadsBatch(records);
    
    console.log(`Gemini mapped ${rawLeads.length} leads.`);
    
    const successLeads: any[] = [];
    const skippedLeads: any[] = [];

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

  } catch (error: any) {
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
  } catch (err: any) {
    console.error('Error running test suite:', err);
  }
}

runAllTests();
