export type Room = { url: string | null; hotel: string; room: string | null; address: string | null; total: number; totalText: string; schedule: string | null; cancellation: string | null; noPaymentToday: boolean; freeCancellation: boolean; cardNeeded: boolean; each: number; travellers: number; check_in: string; check_out: string; city: string; foundAt: string; matched: number | null; rank: number; overBudget?: boolean };
export type SearchEvent = { step?: string; text?: string; matched?: number | null; result?: Room; error?: string };
export function findRoom(req: { city: string; country?: string | null; check_in: string; check_out: string; travellers: number; budget_per_person_usd?: number | null }, opts?: { maxTries?: number; requireCard?: boolean }): AsyncGenerator<SearchEvent, void, void>;
export function searchUrl(req: Record<string, unknown>): string;
export function readTerms(snapshot: string): Record<string, unknown>;
export function sleep(ms: number): Promise<void>;
export function snapshotAll(page: unknown, maxPages?: number): Promise<string>;
export const RATE_SELECT: string;
export function launchOptions(extra?: Record<string, unknown>): Record<string, unknown>;
