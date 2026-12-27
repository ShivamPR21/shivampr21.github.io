import { updates } from '../../../src/lib/home-feed';

// Public release metadata for the companion homepage. No book or article bodies.
export async function GET() {
  const entries = (await updates()).filter(entry => entry.site === 'publication');
  return Response.json(entries.slice(0, 30));
}
