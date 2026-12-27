export function normalizeNaiGatewayUrl(value: unknown): string;
export const NAI_BILLING_PER_USE: 'per-use';
export function normalizeNaiBillingMode(value: unknown): 'per-use' | '';
export function validateNaiApiKey(value: unknown, gatewayUrl?: string): string;
export function resolveNaiConnection(authorization: string, entries: { key: string; gatewayUrl?: string; billingMode?: string }[]): { gatewayUrl: string; billingMode?: 'per-use' };
export function resolveNaiGatewayUrl(authorization: string, entries: { key: string; gatewayUrl?: string }[]): string;
