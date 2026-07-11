'use client';

import React, { useState, useRef, useEffect } from 'react';

type Tab = 'lead-sources' | 'manage-leads';

interface SkippedLead {
  record: any;
  reason: string;
}

const BACKEND_URL = (process.env.NEXT_PUBLIC_BACKEND_URL || 'http://localhost:5000').replace(/\/+$/, '');
const BATCH_SIZE = 10;
const MAX_RETRIES = 3;

export default function Home() {
  const [activeTab, setActiveTab] = useState<Tab>('lead-sources');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  
  // CSV Preview State
  const [rawHeaders, setRawHeaders] = useState<string[]>([]);
  const [rawRecords, setRawRecords] = useState<any[]>([]);
  
  // Extraction State
  const [isExtracting, setIsExtracting] = useState(false);
  const [progress, setProgress] = useState(0);
  const [statusText, setStatusText] = useState('');
  
  // Extracted CRM Data
  const [leads, setLeads] = useState<any[]>([]);
  const [skippedLeads, setSkippedLeads] = useState<SkippedLead[]>([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [theme, setTheme] = useState<'light' | 'dark'>('light');
  const [tableTab, setTableTab] = useState<'active' | 'skipped'>('active');
  const [visibleCount, setVisibleCount] = useState(20);
  const [isImportSuccess, setIsImportSuccess] = useState(false);
  const [sessionMapped, setSessionMapped] = useState(0);
  const [sessionSkipped, setSessionSkipped] = useState(0);
  const [customApiKey, setCustomApiKey] = useState('');

  useEffect(() => {
    const stored = localStorage.getItem('theme');
    if (stored === 'dark' || (!stored && window.matchMedia('(prefers-color-scheme: dark)').matches)) {
      setTheme('dark');
      document.documentElement.classList.add('dark');
    }
    const savedKey = localStorage.getItem('gemini_api_key') || '';
    setCustomApiKey(savedKey);
  }, []);

  const toggleTheme = () => {
    const nextTheme = theme === 'light' ? 'dark' : 'light';
    setTheme(nextTheme);
    localStorage.setItem('theme', nextTheme);
    if (nextTheme === 'dark') {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
  };
  const [isDragActive, setIsDragActive] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleDrag = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.type === 'dragenter' || e.type === 'dragover') {
      setIsDragActive(true);
    } else if (e.type === 'dragleave') {
      setIsDragActive(false);
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragActive(false);

    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      const droppedFile = e.dataTransfer.files[0];
      if (droppedFile.name.endsWith('.csv')) {
        processUploadedFile(droppedFile);
      } else {
        setError('Please upload a valid CSV file.');
      }
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      const selectedFile = e.target.files[0];
      if (selectedFile.name.endsWith('.csv')) {
        processUploadedFile(selectedFile);
      } else {
        setError('Please upload a valid CSV file.');
      }
    }
  };

  const processUploadedFile = async (selectedFile: File) => {
    setFile(selectedFile);
    setError(null);
    setLoading(true);

    const formData = new FormData();
    formData.append('file', selectedFile);

    try {
      const response = await fetch(`${BACKEND_URL}/api/upload-preview`, {
        method: 'POST',
        body: formData,
      });

      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.error || 'Failed to parse CSV.');
      }

      const data = await response.json();
      setRawRecords(data.records);

      if (data.records.length > 0) {
        // Filter headers to match preview columns in screenshot: 
        // CREATED_AT, NAME, EMAIL, COUNTRY_CODE, MOBILE_WITHOUT_COUNTRY_CODE
        const keys = Object.keys(data.records[0]);
        setRawHeaders(keys);
      } else {
        throw new Error('The uploaded CSV file is empty.');
      }
    } catch (err: any) {
      console.error(err);
      setError(err.message || 'An error occurred during file parsing.');
      setFile(null);
    } finally {
      setLoading(false);
    }
  };

  const removeFile = () => {
    setFile(null);
    setRawHeaders([]);
    setRawRecords([]);
    setError(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const startExtraction = async () => {
    if (rawRecords.length === 0) return;
    
    setIsExtracting(true);
    setProgress(0);
    setError(null);

    const totalRecords = rawRecords.length;
    const totalBatches = Math.ceil(totalRecords / BATCH_SIZE);
    
    let allLeads: any[] = [];
    let allSkipped: SkippedLead[] = [];

    const processBatchWithRetry = async (batchRecords: any[], batchIndex: number, attempt = 1): Promise<{ leads: any[], skipped: SkippedLead[] }> => {
      try {
        setStatusText(`Extracting batch ${batchIndex + 1}/${totalBatches} (Attempt ${attempt}/${MAX_RETRIES})...`);
        
        const response = await fetch(`${BACKEND_URL}/api/extract-batch`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ 
            records: batchRecords,
            apiKey: customApiKey || undefined
          }),
        });

        if (!response.ok) {
          const errData = await response.json();
          throw new Error(errData.error || `HTTP error ${response.status}`);
        }

        return await response.json();
      } catch (err: any) {
        if (attempt < MAX_RETRIES) {
          const delay = Math.pow(2, attempt) * 1000;
          setStatusText(`Batch failed. Retrying in ${delay / 1000}s...`);
          await new Promise(resolve => setTimeout(resolve, delay));
          return processBatchWithRetry(batchRecords, batchIndex, attempt + 1);
        } else {
          throw new Error(`Extraction failed at batch ${batchIndex + 1}: ${err.message}`);
        }
      }
    };

    setSessionMapped(0);
    setSessionSkipped(0);

    try {
      for (let i = 0; i < totalRecords; i += BATCH_SIZE) {
        const batchRecords = rawRecords.slice(i, i + BATCH_SIZE);
        const batchIndex = Math.floor(i / BATCH_SIZE);
        
        const result = await processBatchWithRetry(batchRecords, batchIndex);
        
        // Streaming / incremental parsing updates
        setLeads(prev => [...result.leads, ...prev]);
        setSkippedLeads(prev => [...result.skipped, ...prev]);
        
        setSessionMapped(prev => prev + result.leads.length);
        setSessionSkipped(prev => prev + result.skipped.length);
        
        allLeads = [...allLeads, ...result.leads];
        allSkipped = [...allSkipped, ...result.skipped];
        
        const currentProgress = Math.min(Math.round(((i + batchRecords.length) / totalRecords) * 100), 100);
        setProgress(currentProgress);
      }

      // Show success screen inside the modal
      setIsImportSuccess(true);
    } catch (err: any) {
      console.error(err);
      setError(err.message || 'AI extraction failed.');
    } finally {
      setIsExtracting(false);
    }
  };

  const formatDate = (dateStr?: string) => {
    if (!dateStr) return '--';
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return dateStr;
    
    // Jun 23, 2026, 3:37 PM
    const formatted = d.toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    }) + ', ' + d.toLocaleTimeString('en-US', {
      hour: 'numeric',
      minute: '2-digit',
      hour12: true
    });
    return formatted;
  };

  const formatStatus = (statusStr: string) => {
    switch (statusStr) {
      case 'SALE_DONE':
        return <span className="badge badge-info">Sale Done</span>;
      case 'GOOD_LEAD_FOLLOW_UP':
        return <span className="badge badge-success">Good Lead</span>;
      case 'BAD_LEAD':
        return <span className="badge badge-danger">Bad Lead</span>;
      case 'DID_NOT_CONNECT':
      default:
        return <span className="badge badge-gray">Not Dialed</span>;
    }
  };

  const filteredLeads = leads.filter(lead => {
    const term = searchTerm.toLowerCase();
    return (
      (lead.name || '').toLowerCase().includes(term) ||
      (lead.email || '').toLowerCase().includes(term) ||
      (lead.mobile_without_country_code || '').toLowerCase().includes(term) ||
      (lead.company || '').toLowerCase().includes(term)
    );
  });

  return (
    <div className="dashboard-layout">
      {/* Sidebar Navigation */}
      <aside className="sidebar">
        <div className="sidebar-logo">
          <div className="logo-box">G</div>
          <span>GrowEasy</span>
        </div>

        <div className="profile-card">
          <div className="profile-info">
            <div className="profile-avatar">VT</div>
            <div className="profile-text">
              <span className="profile-name">VK Test</span>
              <span className="profile-role">Owner</span>
            </div>
          </div>
          <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>➔</span>
        </div>

        <div className="nav-section">
          <div className="nav-section-title">Main</div>
          <div 
            className={`nav-item ${activeTab === 'lead-sources' ? 'active' : ''}`}
            onClick={() => setActiveTab('lead-sources')}
          >
            <span>🔌</span> Lead Sources
          </div>
          <div 
            className={`nav-item ${activeTab === 'manage-leads' ? 'active' : ''}`}
            onClick={() => {
              setActiveTab('manage-leads');
              setVisibleCount(20);
            }}
          >
            <span>📝</span> Manage Leads
          </div>
        </div>

        <div style={{ marginTop: 'auto', display: 'flex', flexDirection: 'column', gap: '0.75rem', padding: '0.75rem' }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
            <label style={{ fontSize: '0.7rem', fontWeight: 600, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Gemini API Key (Optional)</label>
            <input 
              type="password" 
              placeholder="AIzaSy..." 
              value={customApiKey}
              onChange={(e) => {
                setCustomApiKey(e.target.value);
                localStorage.setItem('gemini_api_key', e.target.value);
              }}
              style={{
                width: '100%',
                padding: '0.5rem',
                fontSize: '0.8rem',
                borderRadius: '0.375rem',
                border: '1px solid var(--border-color, #e2e8f0)',
                backgroundColor: 'var(--bg-main, #f1f5f9)',
                color: 'var(--text-primary, #1e293b)',
                outline: 'none',
              }}
            />
          </div>
          <div className="nav-item" onClick={toggleTheme} style={{ margin: 0 }}>
            <span>{theme === 'light' ? '🌙' : '☀️'}</span> {theme === 'light' ? 'Dark Mode' : 'Light Mode'}
          </div>
        </div>
      </aside>

      {/* Main Panel Content */}
      <main className="main-content">
        {activeTab === 'lead-sources' ? (
          <>
            <div className="page-header">
              <h1 className="page-title">Lead Sources</h1>
              <p className="page-subtitle">Connect, manage, and control all your lead channels from one dashboard.</p>
            </div>

            <div className="grid">
              <div className="card">
                <div className="card-header">
                  <div className="card-icon">📥</div>
                  <h3 className="card-title">CSV Lead Import</h3>
                </div>
                <p className="card-description">
                  Upload a CSV file containing lead information. The smart engine will parse the columns and map them to standard CRM fields automatically.
                </p>
                <button className="btn btn-primary" style={{ marginTop: 'auto' }} onClick={() => setIsModalOpen(true)}>
                  Import Leads
                </button>
              </div>
            </div>
          </>
        ) : (
          <>
            <div className="page-header">
              <h1 className="page-title">Manage Your Leads</h1>
              <p className="page-subtitle">Monitor lead status, assign tasks, and close deals faster.</p>
            </div>

            {/* Metrics */}
            <div className="stats-ribbon">
              <div className="stat-item" style={{ borderLeft: '4px solid #3b82f6' }}>
                <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)', fontWeight: 700 }}>TOTAL LEADS</span>
                <span className="stat-num">{leads.length}</span>
              </div>
              <div className="stat-item" style={{ borderLeft: '4px solid var(--success)' }}>
                <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)', fontWeight: 700 }}>GOOD LEADS</span>
                <span className="stat-num">
                  {leads.filter(l => l.crm_status === 'GOOD_LEAD_FOLLOW_UP').length}
                </span>
              </div>
              <div className="stat-item" style={{ borderLeft: '4px solid var(--danger)' }}>
                <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)', fontWeight: 700 }}>SKIPPED ROWS</span>
                <span className="stat-num">{skippedLeads.length}</span>
              </div>
            </div>

            {/* Table Card */}
            <div className="table-card">
              <div className="table-header-bar">
                <h3 className="card-title" style={{ fontSize: '1rem' }}>Your Leads</h3>
                
                <div style={{ display: 'flex', gap: '1rem', alignItems: 'center' }}>
                  <div className="table-search-box">
                    <input 
                      type="text" 
                      className="table-search-input" 
                      placeholder="Enter email or phone number..." 
                      value={searchTerm}
                      onChange={(e) => setSearchTerm(e.target.value)}
                    />
                    <button className="table-search-btn">🔍</button>
                  </div>
                  <button className="btn btn-secondary" onClick={() => { setSearchTerm(''); }}>
                    🔄 Refresh
                  </button>
                  <button className="btn btn-primary" style={{ backgroundColor: 'var(--primary)' }} onClick={() => setIsModalOpen(true)}>
                    📥 Import CSV
                  </button>
                </div>
              </div>

              {/* Lead Table Tabs */}
              <div className="table-tabs">
                <div 
                  className={`table-tab ${tableTab === 'active' ? 'active' : ''}`}
                  onClick={() => setTableTab('active')}
                >
                  Active Leads
                </div>
                <div 
                  className={`table-tab ${tableTab === 'skipped' ? 'active' : ''}`}
                  onClick={() => setTableTab('skipped')}
                >
                  Skipped Rows {skippedLeads.length > 0 && <span className="tab-badge">{skippedLeads.length}</span>}
                </div>
              </div>

              <div className="leads-table-container">
                {tableTab === 'active' ? (
                  <table className="leads-table">
                    <thead>
                      <tr>
                        <th>Lead Name</th>
                        <th>Email</th>
                        <th>Contact</th>
                        <th>Date Created</th>
                        <th>Company</th>
                        <th>Status</th>
                        <th>Quality</th>
                        <th>Owner</th>
                        <th>Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredLeads.length > 0 ? (
                        filteredLeads.slice(0, visibleCount).map((lead, idx) => (
                          <tr key={idx}>
                            <td style={{ fontWeight: 700, color: 'var(--text-primary)' }}>
                              {lead.name ? lead.name.toLowerCase() : '--'}
                            </td>
                            <td>{lead.email || '--'}</td>
                            <td>
                              {lead.country_code || lead.mobile_without_country_code
                                ? `${lead.country_code || ''}${lead.mobile_without_country_code || ''}`
                                : '--'}
                            </td>
                            <td>{formatDate(lead.created_at)}</td>
                            <td>{lead.company || '--'}</td>
                            <td>{formatStatus(lead.crm_status)}</td>
                            <td>
                              <div className="quality-circle">--</div>
                            </td>
                            <td>
                              <div className="owner-circle">
                                {(lead.lead_owner || 'A').substring(0, 1).toUpperCase()}
                              </div>
                            </td>
                            <td>
                              <button className="btn btn-secondary" style={{ padding: '0.25rem 0.5rem', fontSize: '0.75rem' }}>
                                More ➔
                              </button>
                            </td>
                          </tr>
                        ))
                      ) : (
                        <tr>
                          <td colSpan={9} style={{ textAlign: 'center', padding: '3rem', color: 'var(--text-muted)' }}>
                            No leads imported yet. Go to "Lead Sources" to import leads via CSV.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                ) : (
                  <table className="leads-table">
                    <thead>
                      <tr>
                        <th>Original Row Content (JSON Preview)</th>
                        <th>Reason for Skipping</th>
                      </tr>
                    </thead>
                    <tbody>
                      {skippedLeads.length > 0 ? (
                        skippedLeads.slice(0, visibleCount).map((item, idx) => (
                          <tr key={idx}>
                            <td style={{ maxWidth: '600px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                              <code>{JSON.stringify(item.record)}</code>
                            </td>
                            <td>
                              <span className="badge badge-danger">{item.reason}</span>
                            </td>
                          </tr>
                        ))
                      ) : (
                        <tr>
                          <td colSpan={2} style={{ textAlign: 'center', padding: '3rem', color: 'var(--text-muted)' }}>
                            No skipped records in the current session.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                )}
              </div>
            </div>

            {/* Load More */}
            {tableTab === 'active' && filteredLeads.length > visibleCount && (
              <div style={{ display: 'flex', justifyContent: 'center' }}>
                <button 
                  className="btn btn-secondary" 
                  style={{ borderRadius: '20px', padding: '0.4rem 1.5rem' }}
                  onClick={() => setVisibleCount(prev => prev + 20)}
                >
                  Load more
                </button>
              </div>
            )}
            {tableTab === 'skipped' && skippedLeads.length > visibleCount && (
              <div style={{ display: 'flex', justifyContent: 'center' }}>
                <button 
                  className="btn btn-secondary" 
                  style={{ borderRadius: '20px', padding: '0.4rem 1.5rem' }}
                  onClick={() => setVisibleCount(prev => prev + 20)}
                >
                  Load more
                </button>
              </div>
            )}
          </>
        )}
      </main>

      {/* Import Modal Overlay (Screenshot 1) */}
      {isModalOpen && (
        <div className="modal-overlay">
          <div className="modal-container">
            <div className="modal-header">
              <div>
                <h2 style={{ fontSize: '1.25rem', fontWeight: 800, color: '#111827', marginBottom: '0.25rem' }}>Import Leads via CSV</h2>
                <p style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>Upload a CSV file to bulk import leads into your system.</p>
              </div>
              <button className="modal-close" onClick={() => { if (!isExtracting) setIsModalOpen(false); }}>×</button>
            </div>

            <div className="modal-body">
              {error && (
                <div style={{ background: 'var(--danger-bg)', border: '1px solid var(--danger)', padding: '0.75rem 1rem', borderRadius: '8px', color: 'var(--danger-text)', fontSize: '0.85rem' }}>
                  ⚠️ {error}
                </div>
              )}

              {isImportSuccess ? (
                /* Import Success Screen */
                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '1.5rem', padding: '2rem 1rem', textAlign: 'center' }}>
                  <div style={{ width: '60px', height: '60px', borderRadius: '50%', background: 'var(--success-bg)', color: 'var(--success-text)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '2rem', fontWeight: 'bold' }}>
                    ✓
                  </div>
                  <div>
                    <h3 style={{ fontSize: '1.25rem', fontWeight: 800, color: 'var(--text-primary)', marginBottom: '0.25rem' }}>Import Complete</h3>
                    <p style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>Successfully parsed and processed your CSV file.</p>
                  </div>
                  
                  <div style={{ display: 'flex', gap: '1.5rem', width: '100%', maxWidth: '360px', marginTop: '0.5rem' }}>
                    <div style={{ flex: 1, background: 'var(--gray-bg)', border: '1px solid var(--border-color)', borderRadius: '8px', padding: '0.75rem', display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                      <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)', fontWeight: 700 }}>MAPPED LEADS</span>
                      <strong style={{ fontSize: '1.5rem', color: 'var(--success-text)' }}>{sessionMapped}</strong>
                    </div>
                    <div style={{ flex: 1, background: 'var(--gray-bg)', border: '1px solid var(--border-color)', borderRadius: '8px', padding: '0.75rem', display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                      <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)', fontWeight: 700 }}>SKIPPED ROWS</span>
                      <strong style={{ fontSize: '1.5rem', color: 'var(--danger-text)' }}>{sessionSkipped}</strong>
                    </div>
                  </div>
                </div>
              ) : (
                /* Standard Step 1 or Step 2 Upload flow */
                <>
                  {!file ? (
                    <div 
                      onDragEnter={handleDrag}
                      onDragOver={handleDrag}
                      onDragLeave={handleDrag}
                      onDrop={handleDrop}
                      onClick={() => fileInputRef.current?.click()}
                      style={{
                        border: isDragActive ? '2px dashed var(--primary)' : '2px dashed #cbd5e1',
                        borderRadius: '8px',
                        padding: '3rem 2rem',
                        textAlign: 'center',
                        cursor: 'pointer',
                        background: isDragActive ? 'var(--primary-light)' : '#f8fafc',
                        transition: 'all 0.2s',
                      }}
                    >
                      <input 
                        type="file" 
                        ref={fileInputRef} 
                        style={{ display: 'none' }} 
                        accept=".csv"
                        onChange={handleFileChange}
                      />
                      <div style={{ fontSize: '2.5rem', marginBottom: '0.5rem' }}>📥</div>
                      <h4 style={{ fontWeight: 700, fontSize: '0.95rem', color: '#1f2937', marginBottom: '0.25rem' }}>Click to select or drag & drop a CSV file</h4>
                      <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>Supports Google Ads, Facebook Exports, and custom spreadsheets.</p>
                    </div>
                  ) : (
                    /* Step 2: File Info & Preview */
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
                      <div className="file-upload-block">
                        <div className="file-upload-info">
                          <div className="file-icon">📄</div>
                          <div className="file-meta">
                            <span className="file-name">{file.name}</span>
                            <span className="file-size">{(file.size / 1024).toFixed(2)} KB</span>
                          </div>
                        </div>
                        {!isExtracting && (
                          <button className="file-remove" onClick={removeFile}>×</button>
                        )}
                      </div>

                      {loading ? (
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', padding: '1rem' }}>
                          <div className="spinner"></div>
                          <span style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>Parsing CSV...</span>
                        </div>
                      ) : (
                        rawRecords.length > 0 && (
                          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                            <span style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--text-secondary)' }}>CSV PREVIEW ({rawRecords.length} Rows)</span>
                            <div className="modal-table-container">
                              <table className="modal-table">
                                <thead>
                                  <tr>
                                    {rawHeaders.map((h, idx) => (
                                      <th key={idx}>{h.toUpperCase()}</th>
                                    ))}
                                  </tr>
                                </thead>
                                <tbody>
                                  {rawRecords.slice(0, 10).map((row, rowIdx) => (
                                    <tr key={rowIdx}>
                                      {rawHeaders.map((h, colIdx) => (
                                        <td key={colIdx} style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', maxWidth: '120px' }}>
                                          {String(row[h] || '')}
                                        </td>
                                      ))}
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </div>
                          </div>
                        )
                      )}
                    </div>
                  )}

                  {/* Extraction Progress Info */}
                  {isExtracting && (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', background: '#f8fafc', padding: '1rem', borderRadius: '8px' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.8rem', fontWeight: 700 }}>
                        <span style={{ color: 'var(--primary)' }}>Processing & mapping columns...</span>
                        <span>{progress}%</span>
                      </div>
                      <div style={{ height: '6px', background: '#e2e8f0', borderRadius: '4px', overflow: 'hidden' }}>
                        <div style={{ width: `${progress}%`, height: '100%', backgroundColor: 'var(--primary)', transition: 'width 0.2s' }}></div>
                      </div>
                      <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>{statusText}</span>
                    </div>
                  )}
                </>
              )}
            </div>

            <div className="modal-footer">
              {isImportSuccess ? (
                <button 
                  className="btn btn-primary" 
                  style={{ backgroundColor: 'var(--primary)', width: '100%' }}
                  onClick={() => {
                    setIsModalOpen(false);
                    setIsImportSuccess(false);
                    removeFile();
                    setActiveTab('manage-leads');
                  }}
                >
                  View Leads
                </button>
              ) : (
                <>
                  <button 
                    className="btn btn-secondary" 
                    onClick={() => { if (!isExtracting) setIsModalOpen(false); }}
                    disabled={isExtracting}
                  >
                    Cancel
                  </button>
                  <button 
                    className="btn btn-primary" 
                    style={{ backgroundColor: 'var(--primary)' }}
                    disabled={!file || loading || isExtracting}
                    onClick={startExtraction}
                  >
                    {isExtracting ? 'Uploading...' : 'Upload File'}
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
