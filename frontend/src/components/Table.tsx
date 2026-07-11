import React from 'react';

interface TableProps {
  headers: string[];
  rows: Record<string, any>[];
  maxHeight?: string;
}

export default function Table({ headers, rows, maxHeight = '400px' }: TableProps) {
  if (headers.length === 0 || rows.length === 0) {
    return (
      <div style={{ padding: '2rem', textAlign: 'center', color: 'var(--text-secondary)' }}>
        No data available to display.
      </div>
    );
  }

  return (
    <div className="table-container" style={{ maxHeight }}>
      <div className="table-wrapper">
        <table className="custom-table">
          <thead>
            <tr>
              {headers.map((header, idx) => (
                <th key={idx}>{header}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, rowIdx) => (
              <tr key={rowIdx}>
                {headers.map((header, colIdx) => {
                  const val = row[header];
                  let displayVal = val;
                  
                  // Format object/array values nicely
                  if (typeof val === 'object' && val !== null) {
                    displayVal = JSON.stringify(val);
                  } else if (val === undefined || val === null) {
                    displayVal = '';
                  }

                  return (
                    <td key={colIdx} title={String(displayVal)}>
                      {String(displayVal)}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
