/**
 * Prototype-safe RFC-4180 delimited text parser (CSV / TSV / semicolon-separated).
 * Enforces hard size (5 MB) and data-row (10,000) bounds and stores every record
 * on a null-prototype object (`Object.create(null)`) so hostile headers such as
 * `constructor`, `__proto__`, or `prototype` cannot collide with Object.prototype.
 */

export const MAX_FEED_BYTES = 5 * 1024 * 1024;
export const MAX_FEED_ROWS = 10_000;
const CANDIDATE_DELIMITERS = [',', '\t', ';'];

/**
 * Strip UTF-8 BOM if present.
 * @param {string} text
 */
function stripBom(text) {
  return text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
}

/**
 * Auto-detect delimiter from up to the first 10 physical lines (respecting double quotes).
 * @param {string} text
 * @returns {','|'\t'|';'}
 */
export function detectDelimiter(text) {
  const sampleLines = [];
  let inQuotes = false;
  let current = '';

  for (let i = 0; i < text.length && sampleLines.length < 10; i += 1) {
    const ch = text[i];
    if (ch === '"') {
      if (inQuotes && text[i + 1] === '"') {
        current += '""';
        i += 1;
      } else {
        inQuotes = !inQuotes;
        current += ch;
      }
    } else if (!inQuotes && (ch === '\n' || ch === '\r')) {
      if (ch === '\r' && text[i + 1] === '\n') i += 1;
      if (current.trim().length > 0) sampleLines.push(current);
      current = '';
    } else {
      current += ch;
    }
  }
  if (current.trim().length > 0 && sampleLines.length < 10) {
    sampleLines.push(current);
  }
  if (sampleLines.length === 0) return ',';

  let bestDelim = ',';
  let bestScore = -1;

  for (const delim of CANDIDATE_DELIMITERS) {
    const counts = sampleLines.map((line) => {
      let quoted = false;
      let count = 0;
      for (let i = 0; i < line.length; i += 1) {
        const ch = line[i];
        if (ch === '"') {
          if (quoted && line[i + 1] === '"') i += 1;
          else quoted = !quoted;
        } else if (!quoted && ch === delim) {
          count += 1;
        }
      }
      return count;
    });

    const headerCount = counts[0];
    if (headerCount === 0) continue;

    const consistentLines = counts.filter((c) => c === headerCount).length;
    const score = consistentLines * 1000 + headerCount;
    if (score > bestScore) {
      bestScore = score;
      bestDelim = delim;
    }
  }

  return bestDelim;
}

/**
 * Parse RFC-4180 delimited text into normalized header names and null-prototype row objects.
 * @param {string} rawText
 * @param {{ delimiter?: ','|'\t'|';'|'auto', maxBytes?: number, maxRows?: number }} [options]
 */
export function parseDelimited(rawText, options = {}) {
  if (typeof rawText !== 'string') {
    throw new Error('Feed content must be a UTF-8 string.');
  }

  const maxBytes = options.maxBytes ?? MAX_FEED_BYTES;
  const maxRows = options.maxRows ?? MAX_FEED_ROWS;
  const byteLength = Buffer.byteLength(rawText, 'utf8');
  if (byteLength > maxBytes) {
    throw new Error(`Feed exceeds maximum size of ${maxBytes} bytes (received ${byteLength} bytes).`);
  }

  const text = stripBom(rawText);
  if (!text.trim()) {
    return {
      delimiter: options.delimiter && options.delimiter !== 'auto' ? options.delimiter : ',',
      headers: [],
      duplicateHeaders: [],
      rows: [],
      parseWarnings: ['Input feed is empty.'],
      byteLength,
      truncated: false,
    };
  }

  const delimiter =
    options.delimiter && options.delimiter !== 'auto'
      ? options.delimiter
      : detectDelimiter(text);

  const records = [];
  let row = [];
  let field = '';
  let inQuotes = false;
  let fieldStart = true;
  const parseWarnings = [];

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];

    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
      continue;
    }

    if (fieldStart && ch === '"') {
      inQuotes = true;
      fieldStart = false;
      continue;
    }

    if (ch === delimiter) {
      row.push(field);
      field = '';
      fieldStart = true;
      continue;
    }

    if (ch === '\r' || ch === '\n') {
      if (ch === '\r' && text[i + 1] === '\n') i += 1;
      row.push(field);
      field = '';
      fieldStart = true;
      const isBlank = row.length === 1 && row[0].trim() === '';
      if (!isBlank) {
        records.push(row);
        if (records.length > maxRows + 1) {
          throw new Error(`Feed exceeds maximum allowed row count of ${maxRows} data rows.`);
        }
      }
      row = [];
      continue;
    }

    field += ch;
    fieldStart = false;
  }

  if (inQuotes) {
    parseWarnings.push('Unclosed quoted field detected at end of input.');
  }

  if (!fieldStart || field.length > 0 || row.length > 0) {
    row.push(field);
    const isBlank = row.length === 1 && row[0].trim() === '';
    if (!isBlank) {
      records.push(row);
      if (records.length > maxRows + 1) {
        throw new Error(`Feed exceeds maximum allowed row count of ${maxRows} data rows.`);
      }
    }
  }

  if (records.length === 0) {
    return {
      delimiter,
      headers: [],
      duplicateHeaders: [],
      rows: [],
      parseWarnings: ['No header row found.'],
      byteLength,
      truncated: false,
    };
  }

  const rawHeaders = records[0].map((h) => h.trim().toLowerCase().replace(/\s+/g, '_'));
  const seenHeaders = Object.create(null);
  const duplicateHeaders = [];
  const headers = [];

  for (const h of rawHeaders) {
    if (seenHeaders[h]) {
      duplicateHeaders.push(h);
    } else {
      seenHeaders[h] = true;
    }
    headers.push(h);
  }

  const rows = [];
  for (let r = 1; r < records.length; r += 1) {
    const values = records[r];
    const obj = Object.create(null);
    if (values.length !== headers.length) {
      parseWarnings.push(
        `Row ${r + 1}: expected ${headers.length} column(s) based on header, got ${values.length}.`
      );
    }
    for (let c = 0; c < headers.length; c += 1) {
      const key = headers[c];
      if (!key) continue;
      // Only keep first occurrence if duplicate header exists so later empties cannot mask values.
      if (!(key in obj)) {
        Object.defineProperty(obj, key, {
          value: (values[c] ?? '').trim(),
          enumerable: true,
          writable: true,
          configurable: true,
        });
      }
    }
    rows.push({ lineNumber: r + 1, values: obj });
  }

  return {
    delimiter,
    headers,
    duplicateHeaders,
    rows,
    parseWarnings,
    byteLength,
    truncated: false,
  };
}
