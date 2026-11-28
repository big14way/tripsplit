export type BookResult = { status: "dry-run" | "submitted" | "needs-you" | "rejected"; hotel: string; room: string | null; total: number; totalText: string; cancellation: string | null; schedule: string | null; testCard: boolean; cardAsked: boolean; challenge?: string[]; pageErrors?: string[]; at: string };
export type BookEvent = { step?: string; text?: string; result?: BookResult; error?: string };
export function vaultStatus(): Promise<{ testCard: boolean; card: { brand: string; last4: string } | null; missingDetails: string[] }>;
export function bookRoom(req: { url: string; hotel: string; room?: string | null; approvedTotal: number; check_in: string; check_out: string; travellers: number }, opts?: { live?: boolean }): AsyncGenerator<BookEvent, void, void>;
