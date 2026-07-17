import { neon } from '@neondatabase/serverless';
import { drizzle } from 'drizzle-orm/neon-http';

import { env } from '@/env';

import * as schema from './schema';

/**
 * App-wide Drizzle client over Neon's HTTP driver — fits short-lived serverless
 * invocations. Switch to the WebSocket `neon-serverless` driver only if a caller
 * needs an interactive multi-statement transaction.
 */
export const db = drizzle(neon(env.DATABASE_URL), { schema });
