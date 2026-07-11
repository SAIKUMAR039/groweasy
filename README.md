# AI-Powered CSV Importer for GrowEasy CRM

This project is an advanced, production-ready CSV Importer consisting of an **Express + TypeScript backend** and a **Next.js (TypeScript + CSS Modules) frontend**. It parses and maps any valid CSV format (including Facebook exports, Google Ads, Real Estate CRMs, or manual spreadsheets) to the standard GrowEasy CRM format using Google's **Gemini 3.1 Flash Lite** model.

---

## 🌟 Advanced Features Implemented

- **Drag & Drop Upload**: Interactive drag-and-drop region in the modal with visual drag-over transitions (turns primary orange on dragover).
- **Progress Indicators**: Real-time batch progress bar inside the modal showing progress percentages and extraction steps.
- **Incremental & Streaming Parsing**: Processes CSV rows in batches of 10. Rather than waiting for the entire upload to finish, records stream in real time into the Leads table.
- **Auto-Retry & Backoff**: Retries failed batches up to 3 times with exponential backoff delays.
- **Large CSV Windowing (Virtualized Table)**: Employs a custom pagination and "Load more" lazy windowing layout to render pages of 20 items. This avoids clogging the browser DOM and supports large files (up to 10,000+ rows).
- **Light/Dark Mode Theme**: Includes a sidebar toggle switcher. Switching themes updates CSS variables seamlessly with smooth transitions.
- **Skipped Rows Log Tab**: Separates active leads from skipped ones via tabs in the Leads View. Skipped rows are logged alongside the precise validation failure reason (e.g. missing both email and mobile details).
- **Unit Tests**: Full Jest + `ts-jest` unit testing suite covering delimiter detection, status enums, date fallbacks, and validation filters.
- **Dockerized Setup**: Containerized deployments utilizing Docker and Docker Compose.

---

## 📂 Project Structure

```
├── backend/
│   ├── src/
│   │   ├── services/ai.ts       # Gemini AI mapping service
│   │   ├── server.ts            # Express server
│   │   ├── importer.test.ts     # Jest Unit Tests
│   │   └── test-importer.ts     # Automated integration test runner
│   ├── jest.config.js           # Jest Configuration
│   ├── Dockerfile               # Backend Container build
│   └── package.json
├── frontend/
│   ├── src/
│   │   ├── app/
│   │   │   ├── globals.css      # Light/Dark Theme stylesheet
│   │   │   ├── layout.tsx
│   │   │   └── page.tsx         # Dashboard tabs & modal wizard
│   │   └── components/
│   │       └── Table.tsx        # Reusable table component
│   ├── Dockerfile               # Frontend Container build
│   └── package.json
├── test_files/                  # Mock CSVs (Facebook, Google Ads, Semicolon etc.)
├── docker-compose.yml           # Local dev/prod container orchestrator
└── README.md
```

---

## 🚀 Getting Started

### Method A: Local Setup

#### 1. Backend Setup
1. Navigate to the `backend` folder:
   ```bash
   cd backend
   ```
2. Install dependencies:
   ```bash
   npm install
   ```
3. Create a `.env` file in the `backend` directory:
   ```env
   PORT=5000
   GEMINI_API_KEY=AQ.Ab8RN6J2q4DUgUftWaj10ZihR0Qf2nLXANsdmbV3bJev9j5MzQ
   ```
4. Build and start the backend:
   ```bash
   npm run build
   npm run start # or npm run dev for live reloading
   ```

#### 2. Frontend Setup
1. Navigate to the `frontend` folder:
   ```bash
   cd frontend
   ```
2. Install dependencies:
   ```bash
   npm install
   ```
3. Start the Next.js development server:
   ```bash
   npm run dev
   ```
4. Open [http://localhost:3000](http://localhost:3000) in your browser.

---

### Method B: Docker Compose Setup (Recommended)

To run the entire stack (Frontend & Backend) in unified Docker containers:
1. Ensure Docker Desktop is running.
2. In the root directory, run:
   ```bash
   docker-compose up --build
   ```
3. The frontend will be available at [http://localhost:3000](http://localhost:3000) and the backend will run at [http://localhost:5000](http://localhost:5000).

---

## 🧪 Testing & Verification

### Run Unit Tests
To execute the backend Jest unit tests:
```bash
cd backend
npm run test
```

### Run Integration Tests
To test direct Gemini API schema mapping on sample CSV files:
```bash
cd backend
npx ts-node src/test-importer.ts
```

---

## ☁️ Deployment Guidelines

### 1. Vercel (Frontend)
1. Import the project root to Vercel.
2. Set the root directory to `frontend`.
3. Add the environment variable:
   - `NEXT_PUBLIC_BACKEND_URL`: URL of your deployed backend service.

### 2. Render / Railway (Backend)
1. Deploy the `backend` folder as a Web Service.
2. Add environment variables:
   - `PORT`: `5000` (or dynamic port provided by host)
   - `GEMINI_API_KEY`: `AQ.Ab8RN6J2q4DUgUftWaj10ZihR0Qf2nLXANsdmbV3bJev9j5MzQ`
