/** Study policy for chronological chat collections. Only the visible inventory and ranked IDs enter. */
export function timeline(titles: string[]) {
  const group = (title: string) => title.slice(title.indexOf('/') + 1);
  if (new Set(titles).size !== titles.length || titles.some(t => !/^\d{4}-\d\d-\d\d\/.+/.test(t)))
    throw new Error('Expected unique group-day headings');
  const threads = Map.groupBy(titles.toSorted(), group);
  return (ranked: string[]) => {
    const list = new Set(ranked.slice(0, 4));
    for (let distance = 1; distance <= 3; distance++) for (const title of ranked.slice(0, 2)) {
      const days = threads.get(group(title));
      const index = days?.indexOf(title) ?? -1;
      if (!days || index < 0) throw new Error('Missing day');
      for (const at of [index - distance, index + distance]) if (days[at]) list.add(days[at]);
    }
    return [...new Set([...list, ...ranked])].slice(0, ranked.length);
  };
}
