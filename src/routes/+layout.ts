// The game has no server-side data, so ship "/" as static HTML. This removes
// the serverless cold start from every load and puts "/" in the service
// worker's precache list, which offline launches depend on.
export const prerender = true;
