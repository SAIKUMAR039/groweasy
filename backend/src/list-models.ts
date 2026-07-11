import dotenv from 'dotenv';
dotenv.config();

async function listModels() {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    console.error('Error: GEMINI_API_KEY is not defined.');
    return;
  }
  const url = `https://generativelanguage.googleapis.com/v1beta/models?key=${apiKey}`;
  try {
    const res = await fetch(url);
    const data: any = await res.json();
    if (data.models) {
      console.log('Available models:');
      data.models.forEach((m: any) => console.log(`- ${m.name} (${m.displayName})`));
    } else {
      console.log('No models returned:', data);
    }
  } catch (err: any) {
    console.error('Error listing models:', err.message);
  }
}

listModels();
