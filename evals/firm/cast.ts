/** Who is who. Every person, company and bank here is invented; addresses end in .example, which nobody can own. */
import type { Person } from './world.js';

const at = (domain: string) => (name: string, role: string): Person => ({ name, role, mail: `${name.toLowerCase().normalize('NFKD').replace(/[^a-z ]/g, '').replace(/ /g, '.')}@${domain}` });
export const FIRM = 'Merrowfield Capital';
const us = at('merrowfield.example');

export const team = {
  eleanor: us('Eleanor Voss', 'chief investment officer, chairs the investment committee'),
  ingrid: us('Ingrid Solheim', 'partner, private equity'), devraj: us('Devraj Menon', 'principal, private equity'), clara: us('Clara Osei', 'associate, private equity'), tomasz: us('Tomasz Wilk', 'analyst, private equity'),
  yasmin: us('Yasmin Haddad', 'partner, growth'), kofi: us('Kofi Lindqvist', 'vice president, growth'), lina: us('Li Na Fong', 'associate, growth'),
  martin: us('Martin Achterberg', 'head of listed equities'), priyanka: us('Priyanka Sethi', 'analyst, listed equities'), joonho: us('Joon-ho Bae', 'analyst, listed equities'),
  beatriz: us('Beatriz Camargo', 'head of fund investments'), owen: us('Owen Tregarth', 'vice president, fund investments'), hana: us('Hana Kurosawa', 'analyst, fund investments'),
  fiona: us('Fiona Mbeki', 'general counsel'), rafael: us('Rafael Stern', 'compliance officer'), greta: us('Greta Nyqvist', 'chief financial officer'), samir: us('Samir Qureshi', 'valuations'), dana: us('Dana Whitlock', 'office manager'),
} satisfies Record<string, Person>;

export const corvane = at('corvane.example'), ashgrove = at('ashgrovelyle.example'), tessellate = at('tessellate.example'), oldmoor = at('oldmoor.example');
export const linden = at('lindenmarsh.example')('Petra Havel', 'transaction services partner, Linden Marsh LLP');
export const thorne = at('thorneabara.example')('Gideon Abara', 'partner, Thorne Abara, our counsel');
export const quill = at('quillbridge.example')('Quillbridge Compliance', 'expert network');
export const room = at('vaultlane.example')('Vaultlane Data Rooms', 'data room service');
export const company = at;

export const brokers = {
  brightmoor: at('brightmoor.example')('Callum Reyes', 'analyst, Brightmoor Securities'), calloway: at('callowayreid.example')('Nadia Ferrant', 'analyst, Calloway Reid'),
  nordhavn: at('nordhavn.example')('Lars Eidem', 'analyst, Nordhavn Markets'), sable: at('sableridge.example')('Monique Tran', 'analyst, Sable Ridge Research'),
} satisfies Record<string, Person>;
export const brokerFirm: Record<keyof typeof brokers, string> = { brightmoor: 'Brightmoor Securities', calloway: 'Calloway Reid', nordhavn: 'Nordhavn Markets', sable: 'Sable Ridge Research' };
