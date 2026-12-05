// Stand-ins for Forge server modules, so shared pure functions can run in the local preview.
// Anything that would actually call Jira, Confluence or storage is never reached there.
const unavailable = () => {
  throw new Error('Not available in the local preview');
};
export default { asUser: unavailable, asApp: unavailable };
export const route = () => '';
export const kvs = { get: unavailable, set: unavailable, query: unavailable };
export const WhereConditions = { beginsWith: () => ({}) };
