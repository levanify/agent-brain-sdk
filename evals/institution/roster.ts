/** Meridian development policy. Vocabulary comes from prompts and the visible records directory.
 * Keep institutional assumptions here. The SDK has no investment rules. */
import { coverage, planFromInventory, type ResearchHeader } from '../../src/research.js';

const topics: [RegExp, string[]][] = [
  [
    /consent|permission|permit|opt-in|revok|meeting|handoff|introduction|founder access|trip|former contact/i,
    ['introduction route', 'preferences for', 'january coverage'],
  ],
  [/sponsor|conflict|overload|personnel|handoff|transition/i, ['january coverage']],
  [
    /promise|commitment|support|delivered|workshop|founder request/i,
    ['founder support register', 'founder support working session'],
  ],
  [
    /sourc|outbound|conversion|pipeline|operator|conversation|pass(es|ed)\b|track record|proprietary/i,
    ['confirmed pipeline', 'capital history by crm'],
  ],
  [
    /gate|operating pass|underwriting|technical|independent|commercial/i,
    ['independent operating review', 'customer call', 'investment decision', 'corporate actions'],
  ],
  [
    /cap at|issuer|concentration|co-invest|pro rata|follow-on|exposure/i,
    ['capital and credit', 'final lp statement', 'ownership and term sheet', 'corporate actions'],
  ],
  [
    /suspens|key-person|eligible|re-up|managers?|\bgps?\b|tvpi|paid-in|nav|valuation/i,
    ['advisory committee', 'final lp statement', 'allocation side letter'],
  ],
  [/stress|liquidity|headroom|draw|signed calls|january calls|funding plan/i, ['january call']],
  [/runway|bridge|readout/i, ['treasury call', 'downside debt terms']],
  [/listed|benchmark|currency|public|release|freeze|private conclusions/i, ['custodian statement', 'order check']],
];
// A second development pass. Include related permissions, cash-flow schedules and supporting documents.
const related: [RegExp, string[]][] = [
  [/promise|support|founder|contact/i, ['preferences for', 'founder support working session', 'founder support register']],
  [/spending|long.run|real return/i, ['custodian statement', 'final lp statement']],
  [/runway|bridge|readout/i, ['treasury call', 'ownership and term sheet', 'customer call', 'downside debt terms']],
  [/suspend|re-up|diligence screen/i, ['advisory committee', 'final lp statement', 'january call']],
];
export function rosterQueue(ask: string, rows: ResearchHeader[], extend = false) {
  const units = [...new Set(rows.flatMap((h) => (h.title.includes(' | ') ? [h.title.split(' | ')[0]!] : [])))].sort();
  const desks = units.filter((u) => u !== 'Council');
  if (!desks.length) throw new Error('Missing roster');
  const needs = [
    ...new Set((extend ? [...related, ...topics] : topics).flatMap(([pattern, types]) => (pattern.test(ask) ? types : []))),
  ];
  if (!needs.length) return [];
  const plan = planFromInventory(
    rows,
    desks,
    Object.fromEntries(
      needs.map((need) => [
        need,
        (unit: string, h: ResearchHeader) => {
          if (!h.title.startsWith(unit + ' | ') || !h.title.toLowerCase().includes(need)) return false;
          return need === 'final lp statement' ? ('files' as const) : true;
        },
      ]),
    ),
  );
  const matrix = coverage(plan, new Map());
  if (matrix.unknown) throw new Error('Investigate gaps in the directory before making comparisons');
  const shared = rows.filter((h) => h.title.startsWith('Council | ')).map((h) => h.id);
  return [...new Set([...shared, ...matrix.rows.flatMap((c) => c.ids)])];
}
