const label = process.env.FIRM_RUN ?? 'trial';
if (!/^[a-zA-Z0-9_-]+$/.test(label)) throw new Error('Use a simple run name');
export const root = new URL('runs/' + label + '/', import.meta.url);
export const dbUrl = process.env.PORTFOLIO_DB ?? decodeURIComponent(new URL('db', root).pathname);
