import { addDeals } from './deals.js';
import { addFunds } from './funds.js';
import { addInsights } from './insights.js';
import { addListed } from './listed.js';
import { addChatter, addNoise } from './noise.js';
import { addOwned } from './owned.js';
import { addPersonal } from './personal.js';
import { World } from './world.js';

export function build(): World {
  const world = new World();
  addDeals(world);
  addFunds(world);
  addListed(world);
  addOwned(world);
  addInsights(world);
  addChatter(world);
  addNoise(world);
  addPersonal(world);
  // The same company came back a year later under another name, with other figures.
  for (const q of world.questions) if (q.story === 'cobalt' && !q.ask.includes('Project Cobalt')) q.ask = `This is about Project Cobalt, last year. ${q.ask}`;
  world.check();
  return world;
}
