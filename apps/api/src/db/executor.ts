import type { Database } from './db.module.js';

type Transaction = Parameters<Parameters<Database['transaction']>[0]>[0];

/** Either the pool-backed database or an open transaction: queries run the same on both. */
export type Executor = Database | Transaction;
