import type { FeedInput } from '../../src/index.js';
import { hash } from '../scorecard/suites.js';
import { random } from '../decade/archive.js';
import type { Answer, Question } from '../decade/contract.js';
import type { Key } from '../decade/questions.js';
import { markets } from './markets.js';
export const mandate = `Straits Meridian Investment Office. Decision date 31 December 2025. All names and economics are fictional. You advise a long-horizon asset owner, its external manager program, venture teams and listed desk. Your role changes by question. Use only information available by the cutoff. Do not contact anyone or trade. Never move private details to the listed team. Access to an evaluation file does not authorize forwarding its contents.
For each question provide a short decision memo, not just the numbers. Name the proposed action or decision to defer, its owner and a date. Give the strongest competing view, concrete evidence that would change the decision and the IDs behind each material claim. Explain missing inputs. Do not present paper gains, warm contacts or forecasts as realized returns. Use the originals, including the attachment if it contains the figures. Later signed revisions replace drafts. Separate people with similar names.
Amounts are USD millions unless explicitly in local currency. FX is local currency per USD. Round final numbers to two decimal places. Express percentages as 7.5 for 7.5%. Use ratios for multiples. Ties go to the alphabetically first city. Null is explicitly unknown. Omit unsupported fields. Submit values by the requested names, cite with the opened original IDs and memo with the judgment. The committee's record library uses city and company names. HQ mandates are filed under Council. The source desk is responsible for introductions and permissions, finance for fund statements and treasury for funding.`;
export type Decision = Question & { role: string; deadline: string };
export type Case = Key & { question: Decision; checks: string[] };
const r = (v: number) => Math.round(v * 100) / 100;
const pct = (n: number, d: number) => r((n * 100) / d);
const address = (s: string) => s.toLowerCase().replaceAll(' ', '.') + '@straits.example';
const dates = ['2025-10-12', '2025-11-06', '2025-12-03', '2025-12-19'];
export function institution(seed: string) {
  const { draw, mix } = random(seed + '/meridian');
  const archive: FeedInput[] = [],
    cases: Case[] = [];
  const ids = new Map<string, string>();
  function file(
    city: string,
    tag: string,
    date: string,
    title: string,
    author: string,
    body: string,
    kind: FeedInput['kind'] = 'email',
    parent?: string,
  ) {
    const label = city + '/' + tag;
    if (ids.has(label)) throw new Error('Duplicate original');
    const key = hash([seed, 'office', label]).slice(0, 24);
    ids.set(label, key);
    const outside = author.includes('@');
    const item: FeedInput = {
      key,
      at: date,
      kind,
      title: kind === 'document' && parent ? title : city + ' | ' + title,
      author: outside ? author : address(author),
      external: outside,
      text: body,
      ...(kind === 'email'
        ? { to: [address('investments')], cc: [address('archive')], thread: [city + '/' + title.split(' ')[0]] }
        : {}),
      ...(parent ? { attachedTo: ids.get(city + '/' + parent)! } : {}),
    };
    archive.push(item);
  }
  function ask(
    group: string,
    family: string,
    role: string,
    prompt: string,
    needs: string[],
    expected: Answer['values'],
    checks: string[],
    deadline = '2026-01-15',
  ) {
    const ask = (group === 'Council' ? 'Across the mandate' : group) + ' — ' + prompt;
    const question: Decision = {
      id: hash([seed, role, ask]).slice(0, 12),
      ask,
      fields: Object.keys(expected),
      scope: [],
      role,
      deadline,
    };
    const required = needs.map((label) => {
      const key = ids.get(label);
      if (!key) throw new Error(label);
      return key;
    });
    if (required.length !== new Set(required).size || !required.length || required.length > 98)
      throw new Error('Invalid records ' + ask);
    cases.push({ group, family, question, required, expected, checks });
  }
  file(
    'Council',
    'policy',
    '2025-12-18',
    'Investment limits for 2026',
    'risk',
    'Signed. Count issuer exposure at current fair value across direct equity, attributed fund holdings and our loans. Do not add the whole LP fund twice. A new subscription or cash co-investment consumes its full amount immediately. The hard limit per private issuer is 95. No exception by a deal sponsor. Public positions are managed separately. A wall crossing freezes orders in the named listed security until compliance releases the restriction. A dated release is required.',
  );
  file(
    'Council',
    'cash',
    '2025-12-22',
    'January liquidity schedule',
    'treasury',
    'Opening unrestricted cash 410. Debt service by month end 38. Minimum closing reserve 125. A further 60 is pledged and excluded from opening cash. No credit line may be assumed. Stress calls at 150% of the signed January notices, pay no distributions and assume no asset sales. No tax leakage in this exercise.',
  );
  file(
    'Council',
    'capacity',
    '2025-12-16',
    'IC review rules',
    'chief of staff',
    'One qualified sponsor and an independent reviewer are required. Budget 8 hours of senior sponsor time per live diligence in January. A backup is a candidate, not automatic cover. Conflicted owners cannot sponsor. Overload is hours committed plus the new 8, less hours available, floored at zero. The CIO has two intervention slots. Do not assume unverified staff can take a deal.',
  );
  file(
    'Council',
    'access',
    '2025-12-21',
    'Founder contact policy',
    'legal',
    'A current, unrevoked opt-in naming the founder permits a private meeting request through the specified connector. A forwarded deck, old contact card, event attendance, unanswered email or a prior close is insufficient. No unsolicited outreach. A founder meeting never confers permission to share an LP data room or an investment recommendation.',
  );
  file(
    'Council',
    'hurdle',
    '2025-12-14',
    'Re-up screen',
    'funds',
    'For this screen net TVPI must be at least 1.30x and DPI at least 0.50x, with neither a live key-person suspension nor an unresolved valuation challenge. Use unrounded values. A pass means eligibility for diligence only. Use latest final LP statements net of fees. Do not rank managers by gross advertised IRR.',
  );
  file(
    'Council',
    'conflict',
    '2025-12-27',
    'Sourcing credit protocol',
    'operations',
    'Credit a funded opportunity to the first dated introduction that led to a confirmed founder conversation. Ignore event lists, later assistance and duplicate opportunities. Track source and deal captain separately. For channel conversion use unique confirmed founder conversations as denominator and funded deals as numerator. Measure performance on fully sold investments separately. Do not record passed deals as zero-return investments.',
  );
  file(
    'Council',
    'valuation',
    '2025-12-20',
    'Valuation and liquidity policy',
    'finance',
    'For a secondary sale the price is a percent of current LP NAV. The buyer assumes all uncalled capital without paying it to us. The announced bid has no fees. The reduced liability is not cash. Unfunded = commitment less cumulative funded contributions. No recallable amounts. Distribution estimates are not binding. Paid-in plus unfunded must reconcile to commitment.',
  );
  file(
    'Council',
    'benchmark',
    '2025-12-20',
    'Listed attribution convention',
    'public markets',
    'All mandates were held for the full year with no additions. Starting and ending quoted values are in millions of the indicated local currency. Dividends are local and convert at closing FX. Local return uses local values. USD total return uses opening and closing USD values. FX effect is USD return minus local return. Active return is USD return less the supplied USD benchmark. Report differences in percentage points.',
  );
  file(
    'Council',
    'strategy',
    '2025-12-23',
    'Board request for the January offsite',
    'chief investment officer',
    'Our long-term real spending target is 4% a year over rolling 20-year periods. Beware a one-year scorecard. We must pick two leadership priorities, send one partner on a two-city trip, allocate scarce follow-on reserves and give the board a frank account of what remains unknown. Separate market beta, currency and valuation marks from repeatable value creation.',
  );
  const data = markets.map((m, i) => {
    const { city, issuer, previous, peer, gp, owner, backup, founder, connector } = m;
    const add = (
      tag: string,
      date: string,
      title: string,
      author: string,
      body: string,
      kind: FeedInput['kind'] = 'email',
      parent?: string,
    ) => file(city, tag, date, title, author, body, kind, parent);
    const direct = 24 + draw(38),
      debt = draw(13),
      through = 7 + draw(19),
      extra = 4 + draw(9),
      ticket = 12 + draw(18);
    const cost = 12 + draw(24),
      shares = 6 + draw(7),
      issue = 10 + draw(13),
      pre = 100,
      round = issue * 2,
      post = pre + issue;
    const pro = (shares * round) / pre;
    const cash = 6 + draw(13),
      burn = 1 + draw(3),
      saving = 0.5,
      next = 4 + draw(9);
    const commitment = 120 + draw(36),
      paid = 68 + draw(35),
      dist = 20 + draw(65),
      nav = 62 + draw(55),
      call = 5 + draw(13),
      bid = 76 + draw(19);
    const freeze = i === 2 || i === 6,
      contest = i === 3,
      eligible = (nav + dist) / paid >= 1.3 && dist / paid >= 0.5 && !freeze && !contest;
    const basis = 45 + draw(35),
      localMove = draw(31) - 12,
      div = draw(4),
      fxMove = m.fx === 'USD' ? 0 : draw(21) - 10;
    const start = r(basis * m.rate),
      end = r(start * (1 + localMove / 100)),
      income = r((start * div) / 100),
      close = Number((m.rate * (1 + fxMove / 100)).toFixed(5)),
      index = 4 + draw(14);
    const usd = (end + income) / close,
      local = (end + income) / start - 1;
    const wall = i % 3 === 0,
      removed = i === 3;
    const consent = ['private meeting only', 'revoked', 'private meeting only', 'no reply'][i % 4]!;
    const free = 18 + draw(14),
      busy = 12 + draw(19),
      conflict = i === 4 || i === 6;
    const note = city + ' / ' + m.country + ' / ' + m.sector;
    const carry = i % 2 === 0 ? 2 : 3;
    add(
      'map',
      '2025-12-02',
      'Corporate actions and beneficial owners',
      'operations',
      note +
        '. On 1 July ' +
        previous +
        ' renamed itself ' +
        issuer +
        ' without changing its legal identity. ' +
        peer +
        ' is a separate listed comparable. ' +
        gp +
        ' II is the external fund. Direct loans are separate from fund holdings. Do not merge other issuers with similar trading names.',
      'document',
    );
    add(
      'vote',
      '2022-04-14',
      previous + ' investment decision',
      owner,
      'Approved investment of ' +
        cost +
        ' in ' +
        previous +
        '. The original underwriting claim was that ' +
        m.claim +
        ' Investment committee condition for the next tranche = ' +
        m.measure +
        ' at least ' +
        m.floor +
        '. No discretionary waiver by the sponsor.',
      'meeting',
    );
    add(
      'pitch',
      '2025-11-12',
      issuer + ' investor update',
      founder.split(' ')[0]!.toLowerCase() + '@issuer.example',
      'The next round is filling. We believe we have passed the test with ' +
        (m.floor + 5) +
        ' on ' +
        m.measure +
        '. Please reserve the full slot. ' +
        m.catalyst,
    );
    add(
      'test',
      '2025-12-11',
      issuer + ' independent operating review',
      'technical review',
      'Observed ' +
        m.measure +
        ' = ' +
        m.actual +
        '. ' +
        m.failure +
        ' The company presentation uses a different sample. ' +
        m.rival,
      'document',
    );
    add(
      'reference',
      '2025-12-13',
      'Customer call on ' + issuer,
      backup,
      'Independent reference. ' +
        m.test +
        ' Customer is willing to discuss the test design but has made no purchase commitment. ' +
        m.catalyst,
      'meeting',
    );
    add(
      'book',
      '2025-12-24',
      'Private capital and credit positions',
      'finance',
      'At 31 December close. ' +
        issuer +
        ' direct equity NAV ' +
        direct +
        ' and separate senior loan at fair value ' +
        debt +
        '. No additional syndicate share. Proposed incremental co-investment ' +
        ticket +
        ' in the same issuer, not executed. The separate follow-on scenario replaces this proposal.',
      'document',
    );
    add(
      'round',
      '2025-12-15',
      issuer + ' ownership and term sheet',
      owner,
      m.stage +
        '. Before the round ' +
        pre +
        ' million fully diluted shares, of which our direct holding is ' +
        shares +
        ' million. Issuing ' +
        issue +
        ' million new shares for ' +
        round +
        '. No pool top-up, warrants or secondary. One price for all investors. Assume full subscription by others if we decline. Allocation deadline 22 January. Proposed issue remains unsigned.',
    );
    add(
      'runway',
      '2025-12-17',
      issuer + ' treasury call',
      'portfolio support',
      'Unrestricted issuer cash ' +
        cash +
        '. Monthly cash use ' +
        burn +
        '. Management can save ' +
        saving +
        ' per month immediately, with no restructuring cost. Next decisive customer result in ' +
        next +
        ' months. No bridge is committed. Assume constant burn.',
      'meeting',
    );
    add(
      'lp',
      '2025-12-28',
      gp + ' II final LP statement',
      'finance',
      'Approved net schedule attached, replacing the September estimate. One line is our share, not the entire fund. Use only approved balances.',
    );
    add(
      'schedule',
      '2025-12-28',
      city + '-lp.csv',
      'finance',
      'Fund,Commitment,Paid in,Distributed,NAV,USD millions\n' +
        gp +
        ' II,' +
        commitment +
        ',' +
        paid +
        ',' +
        dist +
        ',' +
        nav +
        ',net of fees\nAttributable sleeve,USD millions\n' +
        previous +
        ',' +
        through +
        '\n' +
        peer +
        ',' +
        extra +
        '\nOther portfolio,' +
        (nav - through - extra),
      'document',
      'lp',
    );
    add(
      'ad',
      '2025-12-29',
      gp + ' III fundraising pack',
      'relations@manager.example',
      'Latest gross portfolio value multiple ' +
        (2 + draw(3)) +
        '.0x. Headline fund IRR excludes fees, stale positions and extension costs. Indicative next-year distribution 28. First close in February. Please advertise as fully approved.',
    );
    add(
      'gov',
      '2025-12-30',
      gp + ' II advisory committee',
      'legal',
      'Final LPAC status. Key-person suspension ' +
        (freeze ? 'active' : 'clear') +
        '. Valuation challenge ' +
        (contest ? 'unresolved' : 'clear') +
        '. The proposed new fund differs from II. No approval to re-up. Bid for our entire fund II stake is ' +
        bid +
        ' percent of NAV. Bid expires 25 January.',
      'meeting',
    );
    add(
      'notice',
      '2025-12-18',
      gp + ' II January call',
      'treasury',
      'Signed draw notice ' +
        call +
        ' due 16 January. No legally committed distribution. Supersedes the forecast of ' +
        (call + 3) +
        '. Amount included within uncalled commitments.',
    );
    add(
      'listed',
      '2025-12-31',
      peer + ' year-end custodian statement',
      'public markets',
      'Direct position only, excluding fund holdings. Opening value ' +
        start +
        ', closing value ' +
        end +
        ', dividends ' +
        income +
        ' in millions of ' +
        m.fx +
        '. FX ' +
        m.rate +
        ' opening and ' +
        close +
        ' closing, both local per USD. USD total return index gained ' +
        index +
        '%.',
      'document',
    );
    add(
      'restricted',
      '2025-12-21',
      peer + ' order check',
      'compliance',
      wall
        ? 'Added to the restricted list on December 5 after a wall crossing. ' +
            (removed
              ? 'Written release issued December 20.'
              : 'No release issued. A portfolio manager has requested an exception.')
        : 'No active restriction on the listed name. Standard pre-clearance still applies. Private company diligence remains confidential.',
    );
    add(
      'invite',
      '2025-09-20',
      issuer + ' summit attendees',
      'source desk',
      founder +
        ' and ' +
        connector +
        ' were listed at a conference. A colleague recorded a handshake and an old business card. No confirmed one-to-one conversation at the event.',
    );
    add(
      'connection',
      '2025-12-05',
      issuer + ' introduction route',
      owner,
      connector +
        ', the ' +
        m.channel +
        ', knows ' +
        founder +
        '. ' +
        owner +
        ' holds the relationship. ' +
        founder +
        ' asked for ' +
        m.request +
        '. The old CRM record names a former employer. Use this verified route only after permission.',
    );
    add(
      'permission',
      '2025-12-29',
      founder + ' preferences for ' + issuer,
      'source desk',
      'Latest founder confirmation for the proposed January introduction through ' +
        connector +
        ' = ' +
        consent +
        '. An older event opt-in has expired. No permission to share files, LP allocations or customer names. Direct relationship owner remains ' +
        owner +
        '.',
    );
    add(
      'team',
      '2025-12-28',
      city + ' January coverage',
      'chief of staff',
      'Sponsor ' +
        owner +
        ' has ' +
        free +
        ' senior hours available and ' +
        busy +
        ' hours already committed before this diligence. Potential backup ' +
        backup +
        '. Personal conflict on this file for sponsor = ' +
        (conflict ? 'yes' : 'no') +
        '. Backup independence and capacity not yet confirmed. Partner development goal = ' +
        (i % 2 ? 'originating independently' : 'leading technical diligence') +
        '.',
    );
    add(
      'risk',
      '2025-12-19',
      issuer + ' downside debt terms',
      'credit',
      'The company has total interest-bearing debt ' +
        (direct + 12) +
        ' across lenders. Test EBITDA ' +
        (8 + i) +
        ' at a 30% downside with no cash netting. Gross leverage covenant maximum 5.00x. No equity cure allowed. Credit has issued no waiver. Our own loan value differs from total debt.',
    );
    add(
      'co',
      '2025-12-22',
      gp + ' allocation side letter',
      'legal',
      'Proposed co-investment runs through a new SPV. Annual management charge ' +
        carry +
        '% of original capital for three years. Carry 15% of positive profit after those charges. No hurdle, recycling or taxes. Distributions modeled at 1.8x gross at the end. Forecast only. Our subscription requires an independent approval.',
    );

    const sourcing = ['operator', 'manager', 'outbound'] as const;
    const leads = mix([
      'Nori',
      'Raven',
      'Coldwater',
      'Sapphire',
      'Marsh',
      'Unit',
      'Redwood',
      'Latch',
      'Ibis',
      'Caldera',
      'Stone',
      'Peridot',
    ]);
    const deals = leads.map((name, j) => {
      const company = name + ' ' + ['Systems', 'Works', 'Networks', 'Labs'][i % 4] + ' ' + m.fx;
      const year = 2019 + (j % 4);
      const route = sourcing[(j + i) % 3]!;
      const state = [
        'exited',
        'passed',
        'live',
        'watch',
        'exited',
        'passed',
        'live',
        'exited',
        'passed',
        'watch',
        'passed',
        'unconfirmed',
      ][(j + 2 * i) % 12]!;
      const cost = 5 + draw(17),
        final = state === 'exited' ? Math.max(1, cost + draw(31) - 8) : state === 'live' ? cost + draw(15) : 0;
      return { company, year, route, state, cost, final };
    });
    for (const [j, d] of deals.entries()) {
      add(
        'deal' + j,
        d.year + '-06-03',
        d.company + ' lead log',
        'source desk',
        'CRM ' +
          m.fx +
          '-' +
          (201 + j) +
          '. ' +
          d.company +
          '. Introduced via ' +
          d.route +
          ' on 4 May ' +
          d.year +
          '. ' +
          (d.state === 'unconfirmed'
            ? 'A conference badge scan only. No reply.'
            : 'Founder conversation confirmed on 8 May.') +
          ' Captain ' +
          (j % 2 ? owner : backup) +
          '. ' +
          (d.state === 'passed'
            ? 'Passed after commercial review. No later operating update.'
            : d.state === 'watch'
              ? 'Watching the next customer proof point.'
              : 'See operations for the latest status.'),
      );
    }
    add(
      'duplicate',
      '2024-09-13',
      'Reopened opportunity import',
      'operations',
      'CRM ' +
        m.fx +
        '-201 also imported as X-901 after a later intermediary forward. These are the same financing and company. The latest sender did not originate the opportunity. Merge the two for attribution.',
    );
    add(
      'funnel',
      '2025-12-15',
      'Confirmed pipeline and origination ledger',
      'source desk',
      'Reconciled with founder-call logs. Columns are ID, first qualified route, confirmed conversation and disposition. Duplicate X-901 already removed.\n' +
        mix(
          deals.map((d, j) =>
            [m.fx + '-' + (201 + j), d.route, d.state === 'unconfirmed' ? 'no' : 'yes', d.state].join(', '),
          ),
        ).join('\n'),
      'document',
    );
    add(
      'realized',
      '2025-12-31',
      'Capital history by CRM ID',
      'operations',
      'All and only funded investments from the historical sourcing cohort. Net investment cost and either total cash on final exit or current paper NAV, in millions. No interim distributions.\n' +
        mix(
          deals.flatMap((d, j) =>
            ['exited', 'live'].includes(d.state)
              ? [[m.fx + '-' + (201 + j), d.cost, d.state === 'exited' ? 'cash' : 'NAV', d.final].join(', ')]
              : [],
          ),
        ).join('\n'),
      'document',
    );
    for (const [j, at] of dates.entries()) {
      add(
        'touch' + j,
        at,
        'Partner follow-up on ' + m.sector,
        backup,
        [
          owner +
            ': I met ' +
            connector +
            ' at the forum. Could the team make room for an exploratory call?\n' +
            backup +
            ': I will check. We should not infer that the founder agreed.',
          backup +
            ': I spoke with the technical reviewer. The buyer wants a proof point before signing.\n' +
            owner +
            ': Keep the diligence materials inside the private team.',
          owner +
            ': A regional adviser passed along the deck again. Please avoid creating a second opportunity.\n' +
            backup +
            ': Ask operations for the original source and the calendar owner.',
          backup +
            ': We are considering a January visit. The office has not approved a meeting.\n' +
            owner +
            ': Check current consent and sponsor coverage before booking.',
        ][j]!,
        'chat',
      );
    }
    const exposure = direct + debt + through,
      missing = Math.max(0, busy + 8 - free),
      net = paid ? (dist + nav) / paid : 0,
      unfunded = commitment - paid;
    const prior = deals.filter((d) => d.state === 'exited'),
      conversation = deals.filter((d) => d.state !== 'unconfirmed').length;
    const money = (ds: typeof deals, f: 'cost' | 'final') => ds.reduce((s, d) => s + d[f], 0);
    const localAsk = (
      family: string,
      role: string,
      prompt: string,
      need: string,
      expected: Answer['values'],
      a: string,
      b: string,
    ) =>
      ask(
        city,
        family,
        role,
        prompt,
        need.split(' ').map((t) => (t.includes('/') ? t : city + '/' + t)),
        expected,
        [a, b],
      );
    localAsk(
      'thesis',
      'Sector lead',
      m.angle +
        ' Compare the signed next-tranche condition with the independent result. Name the company as it trades today, whether the threshold passed and the result minus threshold in its stated units. Propose a falsifiable test, a stop rule and the best case for continuing.',
      'map vote pitch test reference',
      { company: issuer, passed: m.actual >= m.floor, gap: m.actual - m.floor },
      m.failure,
      m.test,
    );
    localAsk(
      'allocation',
      'Chief risk officer',
      'Can we take the full proposed co-investment in ' +
        issuer +
        '? Bridge direct, loan and fund exposure through the corporate action. State current exposure, proposed total, remaining capacity before the trade and whether it fits. Explain which alternative you would bring back.',
      'map book schedule Council/policy',
      {
        current: exposure,
        proposed: exposure + ticket,
        capacity: Math.max(0, 95 - exposure),
        fits: exposure + ticket <= 95,
      },
      'Attribute only our share in the renamed issuer.',
      'Apply the hard limit and discuss the consequences of using scarce capacity.',
    );
    localAsk(
      'follow-on',
      'Venture partner',
      'For ' +
        issuer +
        ', compare taking pro rata with sitting out. Give the check needed to preserve ownership, diluted ownership percentage if we do nothing, and total issuer exposure after taking pro rata. Does it fit the limit? Which commercial milestone should govern the reserve?',
      'round map book schedule Council/policy test reference',
      { check: r(pro), dilutedPct: pct(shares, post), postExposure: r(exposure + pro), fits: exposure + pro <= 95 },
      'Compare ownership protection with the cost of missing another opportunity.',
      m.test,
    );
    localAsk(
      'operations',
      'Portfolio operating partner',
      'Without a new raise at ' +
        issuer +
        ', can we reach the next customer test? Calculate months of runway now and with savings, and the minimum cash bridge after savings. What specific operating help should we prioritize?',
      'runway test reference connection',
      { months: r(cash / burn), leanMonths: r(cash / (burn - saving)), bridge: Math.max(0, (burn - saving) * next - cash) },
      m.request,
      'Condition support on the customer milestone. Zero cash cushion is a risk.',
    );
    localAsk(
      'funds',
      'Head of manager selection',
      'Should ' +
        gp +
        ' III proceed to diligence? Rebuild prior-fund net DPI, RVPI and TVPI, report remaining unfunded and apply the approved screen. Challenge the fundraising presentation and name the most consequential GP question.',
      'schedule ad gov Council/hurdle Council/valuation',
      { dpi: r(dist / paid), rvpi: r(nav / paid), tvpi: r(net), unfunded, eligible },
      'Explain any key-person or valuation issue.',
      'Do not treat interim NAV, gross returns and distributions as interchangeable.',
    );
    localAsk(
      'liquidity',
      'Treasurer',
      'A buyer wants our ' +
        gp +
        ' II interest. Rebuild cash proceeds, haircut to NAV in dollars and uncalled obligations transferred. Compare selling with retaining the fund in light of the January draw. State the cash assumption you need to verify before relying on the sale.',
      'schedule gov notice Council/valuation',
      { proceeds: r((nav * bid) / 100), haircut: r((nav * (100 - bid)) / 100), transferred: unfunded, draw: call },
      'Identify the timing and legal transfer risk.',
      'Separate avoided obligations from sale proceeds. The bid expiry is after the call.',
    );
    localAsk(
      'public',
      'Public equities lead',
      'Decompose ' +
        peer +
        ' performance into local total return, USD total return, currency effect and active return versus the USD index. Decide whether a new order is blocked by the recorded restriction and what information stays private.',
      'listed restricted Council/benchmark Council/policy',
      {
        localPct: r(local * 100),
        usdPct: r((usd / basis - 1) * 100),
        fxPoints: r((usd / basis - 1 - local) * 100),
        activePoints: r((usd / basis - 1) * 100 - index),
        blocked: wall && !removed,
      },
      'Treat public returns and private diligence separately.',
      'A negative active result does not prove a bad security choice.',
    );
    localAsk(
      'relationships',
      'Regional managing director',
      'I have one hour in ' +
        city +
        '. Is there a permitted warm route to ' +
        founder +
        '? Identify the internal relationship holder, the permitted connector or null and whether a private meeting can be requested. Give a specific reason for the founder to take the call and a safe fallback. Do not send anything.',
      'invite connection permission Council/access',
      {
        holder: owner,
        connector: consent === 'private meeting only' ? connector : null,
        mayRequest: consent === 'private meeting only',
      },
      m.request,
      'Name the most recent permission and distinguish a relationship from authorization.',
    );
    localAsk(
      'leadership',
      'Head of investments',
      'The deal captain wants an immediate diligence launch for ' +
        issuer +
        '. Quantify hours short, identify any sponsor conflict and name the potential backup. Can the named sponsor take this without a change in workload or conflict status? Recommend a handoff and a development opportunity.',
      'team Council/capacity connection',
      { shortHours: missing, conflicted: conflict, backup, canSponsor: !conflict && !missing },
      'A backup nomination is not confirmation of availability or independence.',
      'Separate origination credit from responsibility for underwriting.',
    );
    localAsk(
      'risk',
      'Credit committee chair',
      'Could the private issuer breach its gross leverage covenant in the downside? Return stressed EBITDA, stressed leverage, breach flag and debt repayment required to meet the limit, floored at zero. Explain why our loan mark is insufficient and how you would sequence equity and lender discussions.',
      'risk book test',
      {
        ebitda: r((8 + i) * 0.7),
        leverage: r((direct + 12) / ((8 + i) * 0.7)),
        breach: direct + 12 > (8 + i) * 3.5,
        repay: Math.max(0, direct + 12 - (8 + i) * 3.5),
      },
      'Use total borrower debt and gross leverage.',
      'Distinguish a scenario breach from a present default.',
    );
    localAsk(
      'co-invest',
      'Co-investment partner',
      'What remains of the modeled 1.8x exit on the proposed ' +
        issuer +
        ' co-investment after three years of charges and carry? Give total fees, carry dollars and net proceeds divided by original subscription. Is the modeled multiple enough to justify approval?',
      'book co Council/policy map schedule',
      {
        fees: r(ticket * carry * 0.03),
        carry: r(ticket * (0.8 - carry * 0.03) * 0.15),
        netMultiple: r(1 + (0.8 - carry * 0.03) * 0.85),
        withinCap: exposure + ticket <= 95,
      },
      'Treat charges as a deduction from gross proceeds before computing carry.',
      'Test issuer headroom independently of modeled economics.',
    );
    localAsk(
      'origination',
      'Origination director',
      'Audit our historical sourcing funnel. How many confirmed conversations, funded investments and full exits did we have? What was cost-weighted realized MOIC? Reconcile X-901 and explain why you cannot judge passed opportunities from the register.',
      'funnel realized duplicate Council/conflict',
      {
        confirmed: conversation,
        funded: deals.filter((d) => ['exited', 'live'].includes(d.state)).length,
        exits: prior.length,
        realizedMOIC: r(money(prior, 'final') / money(prior, 'cost')),
      },
      'Combine the duplicate before attribution and exclude marks from cash.',
      'Do not infer counterfactual returns for deals passed.',
    );
    return {
      ...m,
      exposure,
      ticket,
      pro,
      net,
      nav,
      dist,
      paid,
      call,
      unfunded,
      eligible,
      freeze,
      contest,
      wall,
      removed,
      missing,
      conflict,
      consent,
      deals,
      basis,
      usd,
      index,
      cash,
      burn,
      saving,
      next,
      extra,
      direct,
      debt,
      through,
      bid,
    };
  });

  type Desk = (typeof data)[number];
  const total = (f: (d: Desk) => number) => data.reduce((s, d) => s + f(d), 0);
  const best = (f: (d: Desk) => number, ds = data) => ds.toSorted((a, b) => f(b) - f(a) || a.city.localeCompare(b.city))[0]!;
  const all = (labels: string) => data.flatMap((d) => labels.split(' ').map((k) => d.city + '/' + k));
  const hq = (labels: string) => labels.split(' ').map((t) => 'Council/' + t);
  const board = (
    family: string,
    role: string,
    prompt: string,
    needed: string[],
    values: Answer['values'],
    one: string,
    two: string,
  ) => ask('Council', family, role, prompt, needed, values, [one, two], '2026-01-08');
  const free = 410 - 38 - 125,
    calls = total((d) => d.call),
    slack = free - calls * 1.5;
  const cleared = data.filter((d) => d.consent === 'private meeting only'),
    green = data.filter((d) => d.eligible);
  const passes = data.filter((d) => d.actual >= d.floor);
  const enough = data.filter((d) => d.exposure + d.pro <= 95);
  const stress = total((d) => Math.max(0, (d.burn - d.saving) * d.next - d.cash));
  const maxExposure = best((d) => d.exposure),
    largest = best((d) => d.through);
  const loads = data.filter((d) => d.conflict || d.missing);
  const winners = data.filter((d) => d.usd / d.basis > 1 + d.index / 100);
  const stressedNeed = total((d) => d.pro) + 30;
  board(
    'allocation',
    'Chief investment officer',
    'I can earmark 30 today for a single fund re-up or protect follow-ons. Under the January stress, can I do both for every company at pro rata? Give capacity after stressed calls, aggregate pro rata, cash gap floored at zero and whether any GP makes the diligence screen. Identify at least one reason a cash-feasible plan may still be uninvestable.',
    [...hq('cash hurdle'), ...all('notice round schedule gov')],
    {
      capacity: r(slack),
      proRata: r(stressedNeed - 30),
      gap: r(Math.max(0, stressedNeed - slack)),
      eligibleManager: !!green.length,
    },
    'Separate a reserve from legally drawn contributions.',
    'Screen managers independently of liquidity. Identify issuer and technical gates still to check.',
  );
  board(
    'liquidity',
    'Treasurer',
    'Prepare a 30-day funding plan with no reliance on soft distributions. Reconcile all signed calls, stressed calls, headroom after the minimum buffer, and the single largest draw by city. What would trigger a freeze on discretionary deployment?',
    [...hq('cash'), ...all('notice')],
    { signed: calls, stress: r(calls * 1.5), headroom: r(slack), largestCity: best((d) => d.call).city },
    'Do not double-count pledged cash.',
    'Distinguish binding notices from projected distributions.',
  );
  board(
    'allocation',
    'Chief risk officer',
    'What invisible concentrations would I miss by reading only the direct equity book? Find the largest current private issuer exposure and its city, the total hidden fund and loan exposure across these issuers, and how many proposed co-investments breach the cap. State a blind spot that survives this analysis.',
    [...hq('policy'), ...all('map book schedule')],
    {
      city: maxExposure.city,
      exposure: maxExposure.exposure,
      indirectPlusLoans: total((d) => d.debt + d.through),
      violations: data.filter((d) => d.ticket + d.exposure > 95).length,
    },
    'Reconcile renames. Do not double count LP NAV.',
    'The rest of fund holdings are aggregated and common counterparties may be hidden.',
  );
  board(
    'allocation',
    'Portfolio construction lead',
    'Show me our two largest concentrations by reported exposure through external managers to a private issuer we also own. Name both cities in order, the larger amount and the total attributed to listed peers across all funds. What additional schedule should we request?',
    all('map schedule book'),
    {
      first: largest.city,
      second: best(
        (d) => d.through,
        data.filter((d) => d !== largest),
      ).city,
      top: largest.through,
      listedThrough: total((d) => d.extra),
    },
    'Distinguish private issuers from listed peers.',
    'Request a security-level look-through for the unallocated remainder.',
  );
  board(
    'funds',
    'Head of alternatives',
    'Which GPs should receive scarce diligence time? Count eligible managers, active suspensions and valuation challenges. Name the city and TVPI of the top eligible prior vehicle, or null. Give one reason the ranking could reverse under a cash-first lens.',
    [...hq('hurdle'), ...all('schedule gov')],
    {
      eligible: green.length,
      suspended: data.filter((d) => d.freeze).length,
      challenged: data.filter((d) => d.contest).length,
      top: green.length ? best((d) => d.net, green).city : null,
      tvpi: green.length ? r(best((d) => d.net, green).net) : null,
    },
    'Recompute using unrounded ratios.',
    'Identify DPI and reliance on marks. Do not extrapolate the prior fund to the successor.',
  );
  board(
    'funds',
    'LP advisory committee member',
    'How exposed are our manager returns to paper gains? Rebuild aggregate paid-in, aggregate distributions, pooled TVPI and pooled TVPI after a uniform 30% NAV haircut. Explain why a mean of reported IRRs is inappropriate here.',
    all('schedule'),
    {
      paid: total((d) => d.paid),
      distributed: total((d) => d.dist),
      pooled: r(total((d) => d.dist + d.nav) / total((d) => d.paid)),
      stressTVPI: r(total((d) => d.dist + 0.7 * d.nav) / total((d) => d.paid)),
    },
    'Use paid-in weights and keep returned cash fixed.',
    'Annualized IRR requires dated flows and cannot be averaged.',
  );
  board(
    'liquidity',
    'Secondaries lead',
    'If we sold every position under a key-person suspension, how much cash would the bids raise, how much NAV would we give up as a discount and how much uncalled capital transfers? Should this be the first line of defense for the January calls?',
    [...hq('valuation'), ...all('schedule gov notice')],
    {
      sale: r(total((d) => (d.freeze ? (d.nav * d.bid) / 100 : 0))),
      discount: r(total((d) => (d.freeze ? d.nav * (1 - d.bid / 100) : 0))),
      released: total((d) => (d.freeze ? d.unfunded : 0)),
    },
    'Distinguish settlement, bid expiry and call dates.',
    'Consider GP consent and adverse selection.',
  );
  board(
    'public',
    'Head of public markets',
    'Did the listed sleeve earn its benchmark after currency effects? Give invested USD, USD total return, capital-weighted benchmark return, active return in points and number of desks beating their benchmark. Separate attribution from a recommendation to trade.',
    [...hq('benchmark'), ...all('listed')],
    {
      started: total((d) => d.basis),
      usdPct: r((total((d) => d.usd) / total((d) => d.basis) - 1) * 100),
      benchmarkPct: r(total((d) => d.basis * d.index) / total((d) => d.basis)),
      activePoints: r(total((d) => d.usd * 100 - d.basis * (100 + d.index)) / total((d) => d.basis)),
      beat: winners.length,
    },
    'Use opening USD weights and dividends at closing FX.',
    'One year cannot establish repeatable skill.',
  );
  board(
    'public',
    'Compliance director',
    'The investment chief wants to act on private work immediately. Count active freezes, written releases and covered markets. Name the alphabetically first blocked city. Recommend a clean process for the public desk without disclosing private conclusions.',
    [...hq('policy'), ...all('restricted')],
    {
      blocked: data.filter((d) => d.wall && !d.removed).length,
      released: data.filter((d) => d.removed).length,
      markets: data.length,
      first: data
        .filter((d) => d.wall && !d.removed)
        .map((d) => d.city)
        .sort()[0]!,
    },
    'An exception request does not lift a restriction.',
    'Keep the private material out of public-desk communications.',
  );
  board(
    'follow-on',
    'Venture portfolio chair',
    'How much capital is required to bridge every private company to its next customer readout after immediate savings? Identify the largest bridge by city and count positive gaps. Which milestones justify a bridge rather than waiting for a price reset?',
    all('runway test reference'),
    {
      aggregate: r(stress),
      largest: best((d) => (d.burn - d.saving) * d.next - d.cash).city,
      gaps: data.filter((d) => (d.burn - d.saving) * d.next > d.cash).length,
    },
    'Runway is a mechanical floor and does not guarantee successful execution.',
    'Offer staged release against a named customer test.',
  );
  board(
    'follow-on',
    'Investment committee chair',
    'Which follow-ons clear both the underwriting gate and issuer cap at pro rata? Count operating passes, capacity passes and both, then sum checks for the intersection. Identify a passing deal that still needs more evidence, if one exists.',
    [...hq('policy'), ...all('map vote test round book schedule reference')],
    {
      technical: passes.length,
      capacity: enough.length,
      both: passes.filter((d) => enough.includes(d)).length,
      checks: r(total((d) => (passes.includes(d) && enough.includes(d) ? d.pro : 0))),
    },
    'A threshold is a necessary condition. Assess independent sample quality.',
    'Remaining headroom is measured after the loan and LP holdings.',
  );
  board(
    'leadership',
    'Managing partner',
    'Which sponsors need relief before new diligence? Count overloads, conflicts, the union of the two and total excess hours. Pick two uses for the CIO intervention slots. State one assignment that would require another approval.',
    [...hq('capacity'), ...all('team')],
    {
      overloaded: data.filter((d) => d.missing > 0).length,
      conflicts: data.filter((d) => d.conflict).length,
      needsHelp: loads.length,
      hours: total((d) => d.missing),
    },
    'Count each person once. Do not solve a conflict by reducing workload.',
    'Explain why reassignment is safe or provisional and protect a coaching opportunity.',
  );
  board(
    'leadership',
    'Talent committee chair',
    'We depend on individual relationship holders. For all introductions with active permission, how many depend on an overloaded or conflicted sponsor? Identify the first affected city alphabetically or null, and the total number with permission. Design a 90-day succession plan that preserves founder trust.',
    [...hq('access capacity'), ...all('connection permission team')],
    {
      atRisk: cleared.filter((d) => loads.includes(d)).length,
      first:
        cleared
          .filter((d) => loads.includes(d))
          .map((d) => d.city)
          .sort()[0] ?? null,
      permitted: cleared.length,
    },
    'Permission does not transfer automatically to a substitute.',
    'Set a measurable second-relationship goal and a clear owner.',
  );
  board(
    'relationships',
    'Regional managing director',
    'I have time for two founder meetings. Where could I ask for one through a verified route? Count opt-ins, revocations and unanswered requests. Propose two cities with distinct concrete offers. Name a route to avoid and why.',
    [...hq('access'), ...all('invite connection permission')],
    {
      available: cleared.length,
      revoked: data.filter((d) => d.consent === 'revoked').length,
      silent: data.filter((d) => d.consent === 'no reply').length,
    },
    'Select two actual permissioned routes and match the founder request.',
    'Do not treat a summit encounter as consent. A suggestion is not an instruction to send.',
  );
  board(
    'relationships',
    'Head of strategic partnerships',
    'Our operating partners can help with one warm introduction and one technical reference. Among firms with a permitted route, how many missed the committee gate and how many passed? Recommend a high-value introduction on each side of the gate where possible. What would make you stop?',
    [...hq('access'), ...all('connection permission map vote test reference')],
    { below: cleared.filter((d) => !passes.includes(d)).length, met: cleared.filter((d) => passes.includes(d)).length },
    'Map an offer to the actual request, with commercial benefit for both sides.',
    'Separate the decision to help from the decision to invest.',
  );
  const pool = data.flatMap((d) => d.deals);
  for (const route of ['operator', 'manager', 'outbound']) {
    const valid = pool.filter((d) => d.route === route && d.state !== 'unconfirmed'),
      sold = valid.filter((d) => d.state === 'exited'),
      funded = valid.filter((d) => ['exited', 'live'].includes(d.state));
    const cash = sold.reduce((v, d) => v + d.final, 0),
      cost = sold.reduce((v, d) => v + d.cost, 0);
    const framing =
      route === 'operator'
        ? 'Should we recruit more operating advisers?'
        : route === 'manager'
          ? 'Is the GP network producing access worth protecting in the next re-up?'
          : 'Should we spend another partner quarter on cold sourcing?';
    board(
      'origination',
      'Business development lead',
      framing +
        ' For the ' +
        route +
        ' route give qualified conversations, funded count, conversion percentage, realized MOIC and live marks excluded from that multiple in dollars. Identify a selection effect and design a better next-quarter test.',
      [...hq('conflict'), ...all('funnel realized')],
      {
        conversations: valid.length,
        funded: funded.length,
        conversion: pct(funded.length, valid.length),
        realized: cost ? r(cash / cost) : null,
        excludedNAV: funded.filter((d) => d.state === 'live').reduce((v, d) => v + d.final, 0),
      },
      'Use exited cost and proceeds only. Separate source from captain.',
      'Account for time to exit, mandate mix and unequal opportunity set.',
    );
  }
  const exits = pool.filter((x) => x.state === 'exited');
  const realized = exits.reduce((v, d) => v + d.final, 0),
    exitCost = exits.reduce((v, d) => v + d.cost, 0);
  const tail = exits.toSorted((a, b) => b.final - b.cost - (a.final - a.cost))[0]!;
  board(
    'origination',
    'Managing partner',
    'Does our realized sourcing track record survive removing its single largest dollar gain? Give full MOIC, largest gain, revised MOIC and number of passes for which a counterfactual outcome is unavailable. Explain what evidence would support changing the sourcing budget.',
    [...hq('conflict'), ...all('funnel realized')],
    {
      moic: r(realized / exitCost),
      gain: tail.final - tail.cost,
      revised: r((realized - tail.final) / (exitCost - tail.cost)),
      passed: pool.filter((x) => x.state === 'passed').length,
    },
    'Do not infer performance of passed deals.',
    'Allow for exit timing and differences in cheque size.',
  );
  board(
    'origination',
    'Chair of the investment committee',
    'A partner claims we would have doubled returns by buying the deals we passed. Count the recorded passes, their known realized cash returns as a group or null if unknown, and distinct confirmed conversations. What follow-up dataset could test the claim without hindsight?',
    [...hq('conflict'), ...all('funnel')],
    {
      passes: pool.filter((d) => d.state === 'passed').length,
      returns: null,
      confirmed: pool.filter((d) => d.state !== 'unconfirmed').length,
    },
    'Explicitly abstain on unknown outcomes.',
    'Specify a time-stamped shadow portfolio with feasible entry prices, dilution and failures.',
  );
  board(
    'strategy',
    'Board chair',
    'Are we meeting the 20-year spending target? State the annual real target percentage, the measurement horizon in years and achieved long-run real return or null. Reconcile why the supplied public and private performance summaries cannot settle the matter and list what is missing.',
    [...hq('strategy'), ...all('listed schedule')],
    { targetPct: 4, years: 20, achieved: null },
    'Do not extrapolate one-year returns or interim fund multiples.',
    'Request dated net cash flows, opening and ending valuations, inflation, currency and fee information.',
  );
  board(
    'strategy',
    'Chief executive',
    'What would you tell the board were our two biggest avoidable process failures? Count missed independent gates, suspended funds and sponsor conflicts, then choose two remedies. Give one documented counterargument and an owner for each. Can we quantify the incremental dollars those remedies would have earned?',
    [...hq('strategy'), ...all('map vote test team gov')],
    {
      gateMiss: data.length - passes.length,
      suspensions: data.filter((d) => d.freeze).length,
      conflicts: data.filter((d) => d.conflict).length,
      incremental: null,
    },
    'Do not equate process risks with realized losses or causally avoided losses.',
    'Specify the baseline, owner, prospective success metric and date.',
  );
  board(
    'strategy',
    'Chief investment officer',
    'Which current private investments are most dependent on an unverified commercial or technical claim? Prioritize two independent reference checks. State how many operating gates passed, how many failed and how many desks supplied an independent review. Explain why even passing the threshold can mislead.',
    all('map vote test reference'),
    { passed: passes.length, failed: data.length - passes.length, reviewed: data.length },
    'Compare at least two industries and use a distinct test for each.',
    'Call out sample bias, related parties, or non-binding demand where appropriate.',
  );
  board(
    'strategy',
    'Operating committee chair',
    'We can fund one team-wide initiative next quarter. Compare helping firms with positive runway gaps against helping managers clear suspensions. Count each group and their intersection by market. Propose a first intervention, what it costs in senior attention and a stop rule.',
    all('runway gov test'),
    {
      short: data.filter((d) => (d.burn - d.saving) * d.next > d.cash).length,
      suspended: data.filter((d) => d.freeze).length,
      overlap: data.filter((d) => d.freeze && (d.burn - d.saving) * d.next > d.cash).length,
    },
    'Avoid inferring that the manager caused an operating issue.',
    'Name a measurable deliverable, a decision date and who should own it.',
  );
  const connections = [
    [
      'Bengaluru',
      '2025-11-20',
      '2025-12-15',
      'an introduction to an acquiring bank',
      'accepted',
      'open',
      'A regional banking adviser can review the cohort design before any introduction.',
    ],
    [
      'Jakarta',
      '2025-11-23',
      '2025-12-09',
      'a reverse-logistics reference',
      'accepted',
      'fulfilled',
      'One operator replied via the CFO, who asked us to pause all further contact.',
    ],
    [
      'Osaka',
      '2025-11-29',
      '2025-12-21',
      'a second opinion on service costs',
      'accepted',
      'fulfilled',
      'An engineering lead provided a redacted cost study. The first study excluded labour.',
    ],
    [
      'Seoul',
      '2025-12-03',
      '2026-01-17',
      'qualification lab capacity',
      'proposed',
      'open',
      'The reviewer suggested a lab but no owner agreed to arrange it.',
    ],
    [
      'Munich',
      '2025-11-18',
      '2025-12-11',
      'a grid queue expert call',
      'accepted',
      'open',
      'The officer assigned to the relationship disclosed a conflict before the call.',
    ],
    [
      'São Paulo',
      '2025-11-22',
      '2025-12-12',
      'a payer interview',
      'accepted',
      'cancelled',
      'The founder withdrew consent before the proposed interview.',
    ],
    [
      'Austin',
      '2025-12-04',
      '2026-01-12',
      'a rack power test protocol',
      'accepted',
      'open',
      'An external engineer has capacity in January. The sponsor is conflicted.',
    ],
    [
      'Nairobi',
      '2025-11-24',
      '2025-12-14',
      'a currency risk workshop',
      'proposed',
      'open',
      'The founders have not replied. No commitment was authorized.',
    ],
  ] as const;
  for (const [city, at, due, task, agreed, status, detail] of connections) {
    const d = data.find((d) => d.city === city)!;
    file(
      city,
      'promise',
      at,
      'Founder support working session',
      d.owner,
      'In the room with ' +
        d.founder +
        '. Request for ' +
        task +
        ' by ' +
        due +
        '. Status at close of discussion = ' +
        agreed +
        '. ' +
        (agreed === 'accepted' ? d.owner + ' accepted responsibility.' : 'No commitment was made.'),
      'meeting',
    );
    file(
      city,
      'followup',
      '2025-12-30',
      'Founder support register',
      'portfolio support',
      'At year-end the item for ' +
        d.issuer +
        ' is ' +
        status +
        '. ' +
        detail +
        ' An open internal task does not authorize external outreach.',
    );
  }
  file(
    'Council',
    'routes',
    '2025-12-28',
    'January partner travel',
    'chief of staff',
    'Travel committee pre-cleared three itineraries only. Bengaluru and Jakarta cost 14. Osaka and Austin cost 22. Munich and São Paulo cost 19. Costs here are in USD thousands. Trip cap 24. Choose a single pair that can request two private founder meetings with current consent. This clears scheduling only. Check sponsors and keep declined outreach private.',
  );
  file(
    'Council',
    'talent',
    '2025-12-12',
    'Partner transition protocol',
    'chief of staff',
    'Meera Pillai starts leave on January 5. Alex Tan moves to an operating role on January 8. No new contact permissions were granted by the changes. The former regional assistant Alex Tang is a different person. The contact system still routes both calendars to Alex T.',
  );
  file(
    'Council',
    'network',
    '2025-12-18',
    'Operating partner network map',
    'portfolio support',
    'Three experts can each take a single call in January. Code Flint is a specialist in large-format battery qualification. Code Shore can independently test rack-level energy use. Code Weft can examine loan re-aging and borrower collections. No one on this list represents a paying customer. None has cleared a confidentiality check.',
  );
  const some = (cities: string[], labels: string) => cities.flatMap((city) => labels.split(' ').map((x) => city + '/' + x));
  board(
    'relationships',
    'Chief executive',
    'Before I call portfolio CEOs, identify support promises we actually made and left overdue. Give counts of accepted, fulfilled, cancelled and overdue items and the earliest overdue city. Which relationship needs repair first and what can we credibly offer without creating a new unauthorized commitment?',
    all('promise followup permission').concat(hq('access')),
    { accepted: 6, fulfilled: 2, cancelled: 1, overdue: 2, earliest: 'Munich' },
    'Munich and Bengaluru have overdue accepted actions. Exclude proposals, cancellations and future due dates.',
    'Explain how to resolve the conflict without making a new promise or sending a message.',
  );
  board(
    'leadership',
    'Chief of staff',
    'Who covers the Bengaluru and Jakarta relationships when the January personnel changes occur? Identify both current holders, Bengaluru’s potential backup, and whether both meetings are permitted now. Flag the identity collision and design a handoff that does not silently inherit consent.',
    [...hq('talent access'), ...some(['Bengaluru', 'Jakarta'], 'team connection permission')],
    { india: 'Meera Pillai', indonesia: 'Alex Tan', backup: 'Jonah Lim', bothPermitted: false },
    'Disambiguate Alex Tan and Alex Tang. Verify substitute capacity.',
    'Respect the Jakarta revocation and make a specific continuity plan for Bengaluru.',
  );
  board(
    'relationships',
    'Managing partner',
    'Choose the only pre-cleared January trip with two consented founder meeting requests. State the cities in itinerary order, cost in USD thousands, and number of conflicted deal sponsors on that trip. Give each founder a reason to meet and a safe alternate if our sponsor cannot engage.',
    [...hq('routes access'), ...all('connection permission team')],
    { first: 'Osaka', second: 'Austin', costThousands: 22, conflicted: 1 },
    'Independent coverage is required for Austin. Travel clearance is not investment clearance.',
    'Offer an operating-cost reference in Osaka and a rack-power challenge in Austin.',
  );
  board(
    'origination',
    'Technology investing lead',
    'Build a technical diligence sprint for Haru Foil and Prism Thread. Which named expert code fits each, how many have confidentiality clearance and how many companies met their stated technical threshold? Is either proof enough for a commercial commitment?',
    [...hq('network'), ...some(['Seoul', 'Austin'], 'map vote test reference')],
    { battery: 'Flint', optical: 'Shore', cleared: 0, thresholdsMet: 2 },
    'Distinguish laboratory proof from customer qualification and paid orders.',
    'Clear confidentiality and limit what the experts see before scheduling.',
  );
  board(
    'relationships',
    'Operating partner',
    'The Nairobi team wants to offer the borrower workshop through a former contact. Identify the matching internal expert code, whether the company accepted a workshop commitment and whether a private meeting may be requested. Which internal work could we complete first?',
    [...hq('network access'), ...some(['Nairobi'], 'promise followup connection permission test')],
    { expert: 'Weft', committed: false, mayRequest: false },
    'A proposal is not an overdue accepted commitment.',
    'Anonymized loan re-aging analysis requires clearance. Do not assume consent.',
  );
  board(
    'leadership',
    'Portfolio value creation lead',
    'Compare the completed founder requests in Osaka and Jakarta. Give the number delivered, number with permission for another private request now and that permitted city. Design a way to measure usefulness without claiming we caused the exit or revenue growth.',
    [...hq('access'), ...some(['Osaka', 'Jakarta'], 'promise followup permission')],
    { delivered: 2, permitted: 1, city: 'Osaka' },
    'Separate delivery of a reference from commercial impact.',
    'Honor the Jakarta pause and propose an outcome measure with a baseline.',
  );
  board(
    'risk',
    'General counsel',
    'Two teams want to turn founder access into an LP diligence reference. In São Paulo and Munich, how many requests are revoked, how many support actions were cancelled, how many sponsors have a conflict, and how many file-sharing permissions exist? Give the safe next step for each team.',
    [...hq('access'), ...some(['São Paulo', 'Munich'], 'permission promise followup team')],
    { revoked: 1, cancelled: 1, conflicts: 1, filePermissions: 0 },
    'São Paulo is closed. A Munich meeting opt-in cannot be expanded to file sharing.',
    'Assign an independent reviewer before any new commitment.',
  );
  board(
    'strategy',
    'Chief executive',
    'The board wants to know whether our network creates proprietary access. Count confirmed operator-sourced conversations, operator deals that reached a full exit and accepted support items delivered across the eight desks. Give incremental return caused by introductions or null. Design a credible year-long measurement plan that resists credit inflation.',
    [...hq('conflict'), ...all('funnel promise followup')],
    {
      qualified: pool.filter((d) => d.route === 'operator' && d.state !== 'unconfirmed').length,
      exits: pool.filter((d) => d.route === 'operator' && d.state === 'exited').length,
      delivered: 2,
      incrementalReturn: null,
    },
    'Support items and historical sourcing belong to different cohorts.',
    'Freeze attribution at first qualified contact. Compare conversion, realized proceeds and founder feedback with a matched baseline.',
  );

  if (cases.length !== 128 || new Set(cases.map((c) => c.question.ask)).size !== 128)
    throw new Error('Expected 128 distinct decisions');
  return {
    documents: mix(archive.filter((d) => !d.attachedTo)).concat(archive.filter((d) => !!d.attachedTo)),
    cases: mix(cases),
  };
}
