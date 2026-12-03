import { ConvexHttpClient } from 'convex/browser';
import { anyApi } from 'convex/server';

const CONVEX_URL =
  process.env.CONVEX_URL ||
  process.env.NEXT_PUBLIC_CONVEX_URL ||
  '';

let client: ConvexHttpClient | null = null;

export function getConvexClient(): ConvexHttpClient {
  if (!CONVEX_URL) {
    throw new Error(
      'CONVEX_URL / NEXT_PUBLIC_CONVEX_URL is not set. Run `npx convex dev` to connect your Convex deployment.'
    );
  }
  if (!client) {
    client = new ConvexHttpClient(CONVEX_URL);
  }
  return client;
}

export const convexApi = anyApi;
