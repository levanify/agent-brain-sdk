/** Optional calculator for the reader. Accept only the four opened, simple CSV exports.
 * No ledger, expected labels, file system, database or knowledge of the generator. */
import type { Call } from './mcp.js';

export function reconcile(calls: Call[]) {
  const documents = calls.filter((c) => c.tool === 'open');
  function parse(header: string) {
    const found = documents.filter((d) => d.result.includes('\n' + header + '\n'));
    if (found.length !== 1) throw new Error('Missing or ambiguous table ' + header);
    const rows = found[0]!.result
      .split('\n' + header + '\n')[1]!
      .split('\n</agent-brain>')[0]!
      .trim()
      .split('\n')
      .map((line) => line.split(','));
    if (
      rows.some((r) => r.length !== header.split(',').length || r.some((v) => !v)) ||
      new Set(rows.map((r) => r[0])).size !== rows.length
    )
      throw new Error('Malformed or duplicate rows');
    return { cite: documents.indexOf(found[0]!) + 1, rows };
  }
  const register = parse('project,company,status');
  const minutes = parse('project,lead,decision,control,cheque_usdm,approved_plan_usdm');
  const risk = parse('project,required_control');
  const ledger = parse('company,settled_usdm');
  const find = (rows: string[][], id: string) => {
    const match = rows.find((r) => r[0] === id);
    if (!match) throw new Error('Unmatched row ' + id);
    return match;
  };
  const exits = register.rows.filter((row) => row[2] === 'realised');
  if (exits.length !== ledger.rows.length || new Set(exits.map((r) => r[1])).size !== exits.length)
    throw new Error('Ledger count or identity conflict');
  const rows = exits.map((r) => {
    const project = r[0]!,
      company = r[1]!;
    const vote = find(minutes.rows, project);
    const cheque = Number(vote[4]),
      plan = Number(vote[5]),
      cash = Number(find(ledger.rows, company)[1]);
    if (![cheque, plan, cash].every(Number.isSafeInteger) || vote[2] !== 'buy' || !['waive', 'require'].includes(vote[3]!))
      throw new Error('Invalid or unapproved figures');
    return {
      project,
      company,
      lead: vote[1]!,
      control: find(risk.rows, project)[1]!,
      waived: vote[3] === 'waive',
      cheque,
      plan,
      cash,
      profit: cash - cheque,
      shortfall: Math.max(0, plan - cash),
      loss: Math.max(0, cheque - cash),
    };
  });
  return { citations: [ledger.cite, register.cite, minutes.cite, risk.cite], rows };
}
