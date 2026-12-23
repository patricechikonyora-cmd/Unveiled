export interface LegalContact { entity?: string; email?: string; address?: string; safetyName?: string; safetyEmail?: string }
export type LegalBlock = string | string[];
export interface LegalPage { title: string; intro: string; sections: [string, LegalBlock[]][] }
export const POLICY_VERSION: string;
export const POLICY_DATE: string;
export const LEGAL_ORDER: string[];
export function legalPages(c?: LegalContact): Record<string, LegalPage>;
