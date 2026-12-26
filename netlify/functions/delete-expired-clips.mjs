// Runs every hour on the published site. The storage code lives in the site
// itself (src/routes/api/highlights), so this only has to call it.
export default async () => {
  const res = await fetch(`${process.env.URL}/api/highlights`, { method: 'DELETE' });
  if (!res.ok) throw new Error(`deleting expired clips failed: HTTP ${res.status}`);
  console.log('expired files deleted:', (await res.json()).deleted);
};

export const config = { schedule: '@hourly' };
