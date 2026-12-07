/**
 * 2026-2027 E-Commerce Seasonal Peak Calendar & RFC-5545 (.ics) Generator.
 * Pure offline UTC date arithmetic with exact verified US floating holidays,
 * CRLF endings, UTF-8-safe 75-octet line folding, and per-item CATEGORIES escaping.
 */

const EVENTS = Object.freeze([
  {
    id: 'new-year-reset',
    name: 'New Year Reset & Wellness',
    quarter: 'Q1',
    category: 'Wellness & Beauty',
    priority: 'core',
    dates: { 2026: '2026-01-10', 2027: '2027-01-10' },
    dateType: 'window',
    defaultLeadDays: 21,
    channels: ['Paid Social', 'UGC Video', 'Email / SMS'],
    hook: 'Convert January resolution momentum into starter bundles and subscriptions.',
  },
  {
    id: 'valentines-day',
    name: "Valentine's Day",
    quarter: 'Q1',
    category: 'Gifting',
    priority: 'tier1',
    dates: { 2026: '2026-02-14', 2027: '2027-02-14' },
    dateType: 'fixed',
    defaultLeadDays: 21,
    channels: ['Paid Social', 'Studio Photo', 'Email / SMS'],
    hook: 'Gift sets, expedited shipping callouts, and gift-message add-ons.',
  },
  {
    id: 'spring-launch',
    name: 'Spring Collection Launch',
    quarter: 'Q1',
    category: 'Seasonal Launch',
    priority: 'core',
    dates: { 2026: '2026-03-20', 2027: '2027-03-20' },
    dateType: 'fixed',
    defaultLeadDays: 21,
    channels: ['Paid Social', 'Studio Photo', 'UGC Video'],
    hook: 'Refresh hero creatives, PDP comparison grids, and lookbook drops.',
  },
  {
    id: 'earth-day',
    name: 'Earth Day',
    quarter: 'Q2',
    category: 'Wellness & Beauty',
    priority: 'milestone',
    dates: { 2026: '2026-04-22', 2027: '2027-04-22' },
    dateType: 'fixed',
    defaultLeadDays: 14,
    channels: ['Email / SMS', 'UGC Video', 'Amazon / PDP'],
    hook: 'Highlight verifiable refill packs, materials, and durability claims.',
  },
  {
    id: 'mothers-day',
    name: "Mother's Day (US)",
    quarter: 'Q2',
    category: 'Gifting',
    priority: 'tier1',
    dates: { 2026: '2026-05-10', 2027: '2027-05-09' },
    dateType: 'floating_us',
    defaultLeadDays: 21,
    channels: ['Paid Social', 'UGC Video', 'Email / SMS'],
    hook: '2nd Sunday of May — curated gift bundles and clear delivery cutoff banners.',
  },
  {
    id: 'memorial-day',
    name: 'Memorial Day (US)',
    quarter: 'Q2',
    category: 'Flash Deals',
    priority: 'core',
    dates: { 2026: '2026-05-25', 2027: '2027-05-31' },
    dateType: 'floating_us',
    defaultLeadDays: 21,
    channels: ['Paid Social', 'Email / SMS', 'Amazon / PDP'],
    hook: 'Last Monday of May — long-weekend sitewide promos and summer kickoff.',
  },
  {
    id: 'fathers-day',
    name: "Father's Day (US)",
    quarter: 'Q2',
    category: 'Gifting',
    priority: 'tier1',
    dates: { 2026: '2026-06-21', 2027: '2027-06-20' },
    dateType: 'floating_us',
    defaultLeadDays: 21,
    channels: ['Paid Social', 'UGC Video', 'Email / SMS'],
    hook: '3rd Sunday of June — utility-focused hero creatives and gift guides.',
  },
  {
    id: 'prime-day',
    name: 'Amazon Prime Day Window (Estimated)',
    quarter: 'Q3',
    category: 'Flash Deals',
    priority: 'tier1',
    dates: { 2026: '2026-07-14', 2027: '2027-07-13' },
    dateType: 'estimated_window',
    defaultLeadDays: 30,
    channels: ['Amazon / PDP', 'Paid Social', 'Email / SMS'],
    hook: 'Historical mid-July Tuesday start — sync Amazon A+ modules and DTC counter-promos.',
  },
  {
    id: 'back-to-school',
    name: 'Back to School Peak',
    quarter: 'Q3',
    category: 'Seasonal Launch',
    priority: 'core',
    dates: { 2026: '2026-08-15', 2027: '2027-08-15' },
    dateType: 'window',
    defaultLeadDays: 21,
    channels: ['Paid Social', 'UGC Video', 'Amazon / PDP'],
    hook: 'Multi-pack bundles, dorm/desk essentials, and student value messaging.',
  },
  {
    id: 'labor-day',
    name: 'Labor Day (US)',
    quarter: 'Q3',
    category: 'Flash Deals',
    priority: 'core',
    dates: { 2026: '2026-09-07', 2027: '2027-09-06' },
    dateType: 'floating_us',
    defaultLeadDays: 21,
    channels: ['Paid Social', 'Email / SMS'],
    hook: '1st Monday of September — end-of-summer clearance and fall preview.',
  },
  {
    id: 'fall-prime-deals',
    name: 'Prime Big Deal Days Window (Estimated)',
    quarter: 'Q4',
    category: 'Flash Deals',
    priority: 'core',
    dates: { 2026: '2026-10-06', 2027: '2027-10-05' },
    dateType: 'estimated_window',
    defaultLeadDays: 21,
    channels: ['Amazon / PDP', 'Email / SMS', 'Paid Social'],
    hook: 'Historical early-October start — warm up Q4 prospecting audiences ahead of BFCM.',
  },
  {
    id: 'halloween',
    name: 'Halloween',
    quarter: 'Q4',
    category: 'Seasonal Launch',
    priority: 'milestone',
    dates: { 2026: '2026-10-31', 2027: '2027-10-31' },
    dateType: 'fixed',
    defaultLeadDays: 21,
    channels: ['Paid Social', 'UGC Video', 'Email / SMS'],
    hook: 'Themed limited drops and last-chance delivery countdowns.',
  },
  {
    id: 'singles-day-11-11',
    name: "Singles' Day (11.11)",
    quarter: 'Q4',
    category: 'Flash Deals',
    priority: 'core',
    dates: { 2026: '2026-11-11', 2027: '2027-11-11' },
    dateType: 'fixed',
    defaultLeadDays: 21,
    channels: ['Paid Social', 'Email / SMS', 'Studio Photo'],
    hook: 'Self-gifting bundles and early VIP holiday access.',
  },
  {
    id: 'black-friday',
    name: 'Black Friday',
    quarter: 'Q4',
    category: 'Flash Deals',
    priority: 'tier1',
    dates: { 2026: '2026-11-27', 2027: '2027-11-26' },
    dateType: 'floating_us',
    defaultLeadDays: 30,
    channels: ['Paid Social', 'UGC Video', 'Studio Photo', 'Email / SMS', 'Amazon / PDP'],
    hook: 'Friday after US Thanksgiving — highest-intent annual acquisition & bundle peak.',
  },
  {
    id: 'cyber-monday',
    name: 'Cyber Monday',
    quarter: 'Q4',
    category: 'Flash Deals',
    priority: 'tier1',
    dates: { 2026: '2026-11-30', 2027: '2027-11-29' },
    dateType: 'floating_us',
    defaultLeadDays: 30,
    channels: ['Paid Social', 'Email / SMS', 'Amazon / PDP'],
    hook: 'Monday after Black Friday — final-hours urgency, gift cards, and retention offers.',
  },
  {
    id: 'q4-shipping-cutoff',
    name: 'Q4 Ground Shipping Cutoff',
    quarter: 'Q4',
    category: 'Retention & Shipping',
    priority: 'tier1',
    dates: { 2026: '2026-12-16', 2027: '2027-12-16' },
    dateType: 'window',
    defaultLeadDays: 14,
    channels: ['Email / SMS', 'Paid Social'],
    hook: 'Final domestic ground delivery deadline before pivoting to express/digital gift cards.',
  },
  {
    id: 'boxing-day-clearance',
    name: 'Boxing Day & Year-End Clearance',
    quarter: 'Q4',
    category: 'Retention & Shipping',
    priority: 'core',
    dates: { 2026: '2026-12-26', 2027: '2027-12-26' },
    dateType: 'fixed',
    defaultLeadDays: 14,
    channels: ['Email / SMS', 'Paid Social'],
    hook: 'Convert holiday gift cards and move seasonal C-class inventory.',
  },
]);

function addDaysUtc(isoDate, deltaDays) {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  const yy = String(dt.getUTCFullYear()).padStart(4, '0');
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(dt.getUTCDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

function toIcsDate(isoDate) {
  return isoDate.replace(/-/g, '');
}

/**
 * Escape a single RFC-5545 TEXT property value.
 * @param {string} value
 */
export function escapeIcsText(value) {
  return String(value ?? '')
    .replace(/\\/g, '\\\\')
    .replace(/\r\n|\r|\n/g, '\\n')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,');
}

/**
 * Fold an RFC-5545 content line to <= 75 UTF-8 octets using CRLF + single space,
 * never splitting inside a multi-byte UTF-8 character.
 * @param {string} line
 */
export function foldIcsLine(line) {
  const maxBytes = 75;
  if (Buffer.byteLength(line, 'utf8') <= maxBytes) {
    return line;
  }
  const parts = [];
  let current = '';
  let currentBytes = 0;
  let limit = maxBytes;

  for (const ch of line) {
    const chBytes = Buffer.byteLength(ch, 'utf8');
    if (currentBytes + chBytes > limit && current.length > 0) {
      parts.push(current);
      current = ` ${ch}`;
      currentBytes = 1 + chBytes;
      limit = maxBytes;
    } else {
      current += ch;
      currentBytes += chBytes;
    }
  }
  if (current.length > 0) {
    parts.push(current);
  }
  return parts.join('\r\n');
}

/**
 * Build an RFC-5545 compliant .ics calendar string (CRLF terminated).
 * Note: CATEGORIES items are escaped individually and joined by unescaped commas.
 * @param {Array<object>} occurrences
 * @param {boolean} [includeKickoffs=true]
 */
export function buildIcsCalendar(occurrences, includeKickoffs = true) {
  const dtStamp = '20261207T000000Z';
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//GMV//Ecommerce Toolkit MCP 1.0.0//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'X-WR-CALNAME:GMV E-Commerce Retail Calendar (2026-2027)',
  ];

  const emitEvent = ({ uid, startIso, summary, description, categories }) => {
    lines.push('BEGIN:VEVENT');
    lines.push(`UID:${uid}`);
    lines.push(`DTSTAMP:${dtStamp}`);
    lines.push(`DTSTART;VALUE=DATE:${toIcsDate(startIso)}`);
    lines.push(`DTEND;VALUE=DATE:${toIcsDate(addDaysUtc(startIso, 1))}`);
    lines.push(`SUMMARY:${escapeIcsText(summary)}`);
    lines.push(`DESCRIPTION:${escapeIcsText(description)}`);
    if (categories.length > 0) {
      // RFC-5545 Section 3.8.1.2: comma-separated list of individually escaped TEXT values.
      lines.push(`CATEGORIES:${categories.map(escapeIcsText).join(',')}`);
    }
    lines.push('TRANSP:TRANSPARENT');
    lines.push('END:VEVENT');
  };

  for (const ev of occurrences) {
    const baseCategories = ['E-Commerce', ev.quarter, ev.category];
    if (includeKickoffs) {
      emitEvent({
        uid: `${ev.id}-${ev.year}-kickoff@gmv.dev`,
        startIso: ev.creativeKickoffDate,
        summary: `[Kickoff] ${ev.name} (${ev.leadDays}d lead)`,
        description: `Creative production kickoff for ${ev.name} (peak ${ev.peakDate}).\nChannels: ${ev.channels.join(', ')}\nHook: ${ev.hook}\nSource: https://gmv.dev/free-tools`,
        categories: [...baseCategories, 'Creative Kickoff'],
      });
    }
    emitEvent({
      uid: `${ev.id}-${ev.year}-peak@gmv.dev`,
      startIso: ev.peakDate,
      summary: `${ev.name} — Retail Peak`,
      description: `${ev.hook}\nChannels: ${ev.channels.join(', ')}\nDate type: ${ev.dateType}\nSource: https://gmv.dev/free-tools`,
      categories: baseCategories,
    });
  }

  lines.push('END:VCALENDAR');
  return `${lines.map(foldIcsLine).join('\r\n')}\r\n`;
}

/**
 * Query 2026-2027 e-commerce retail calendar events and optionally export RFC-5545 .ics.
 * @param {{
 *   year?: 2026|2027|'both',
 *   quarter?: 'Q1'|'Q2'|'Q3'|'Q4',
 *   category?: string,
 *   priority?: 'tier1'|'core'|'milestone',
 *   leadDays?: number,
 *   includeIcs?: boolean,
 *   includeKickoffsInIcs?: boolean,
 * }} [params]
 */
export function getEcommerceCalendar({
  year = 'both',
  quarter,
  category,
  priority,
  leadDays,
  includeIcs = false,
  includeKickoffsInIcs = true,
} = {}) {
  const years = year === 'both' ? [2026, 2027] : [year];
  const catFilter = category ? category.trim().toLowerCase() : null;

  const occurrences = [];
  for (const y of years) {
    for (const def of EVENTS) {
      if (quarter && def.quarter !== quarter) continue;
      if (priority && def.priority !== priority) continue;
      if (catFilter && !def.category.toLowerCase().includes(catFilter)) continue;

      const peakDate = def.dates[y];
      const effectiveLeadDays = leadDays ?? def.defaultLeadDays;
      occurrences.push({
        id: def.id,
        year: y,
        quarter: def.quarter,
        name: def.name,
        category: def.category,
        priority: def.priority,
        peakDate,
        dateType: def.dateType,
        leadDays: effectiveLeadDays,
        creativeKickoffDate: addDaysUtc(peakDate, -effectiveLeadDays),
        channels: [...def.channels],
        hook: def.hook,
      });
    }
  }

  occurrences.sort((a, b) => a.peakDate.localeCompare(b.peakDate) || a.id.localeCompare(b.id));

  const result = {
    years,
    filters: {
      quarter: quarter ?? null,
      category: category ?? null,
      priority: priority ?? null,
      leadDaysOverride: leadDays ?? null,
    },
    count: occurrences.length,
    events: occurrences,
  };

  if (includeIcs) {
    result.ics = buildIcsCalendar(occurrences, includeKickoffsInIcs);
  }

  return result;
}
