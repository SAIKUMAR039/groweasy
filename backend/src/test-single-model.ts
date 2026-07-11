import dotenv from 'dotenv';
dotenv.config();

const models = [
  'gemini-2.0-flash',
  'gemini-2.0-flash-lite',
  'gemini-3.5-flash',
  'gemini-flash-latest',
  'gemini-2.5-flash-lite',
];

async function tryModels() {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    console.error('GEMINI_API_KEY is not defined.');
    return;
  }

  for (const model of models) {
    console.log(`\nTrying model: ${model}...`);
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`;
    const payload = {
      contents: [{ parts: [{ text: 'Hello, respond with {"status": "ok"} in JSON.' }] }],
      generationConfig: { responseMimeType: 'application/json' },
    };

    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      const text = await res.text();
      console.log(`Status: ${res.status}`);
      console.log(`Response:`, text.substring(0, 300));
    } catch (err: any) {
      console.error(`Error:`, err.message);
    }
  }
}

tryModels();
