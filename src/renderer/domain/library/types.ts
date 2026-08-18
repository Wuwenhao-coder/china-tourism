import type { PricingInput, PricingResult } from '../pricing/calculator';

export interface ProductRecord {
  id: string;
  code: string;
  name: string;
  tags: string[];
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ProductListRecord extends ProductRecord {
  latestVersion: {
    versionNumber: number;
    name: string;
    vehicleName: string;
    createdAt: string;
  } | null;
}

export interface PricingVersionRecord {
  id: string;
  productId: string;
  versionNumber: number;
  name: string;
  description: string;
  createdAt: string;
  schemaVersion: 1;
  inputs: PricingInput;
  results: PricingResult;
}

export interface VersionSummary {
  id: string;
  productId: string;
  versionNumber: number;
  name: string;
  createdAt: string;
  benchmarkPax: number;
  breakEvenPax: number | null;
}
