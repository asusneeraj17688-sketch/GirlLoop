import { vi } from "vitest";
import "@testing-library/jest-dom/vitest";

vi.mock("@/server/supabase-admin", () => ({
  assertAccountNotBanned: vi.fn(async () => undefined),
  isPersistentAuthConfigured: vi.fn(() => false),
  requirePersistentAuthConfiguration: vi.fn(),
  findPersistentAppAccountByEmail: vi.fn(async () => null),
  findPersistentAppSession: vi.fn(async () => null),
  persistPersistentAppAccount: vi.fn(async () => undefined),
  persistPersistentAppSession: vi.fn(async () => undefined),
  deletePersistentAppSession: vi.fn(async () => undefined),
  adjustWalletBalance: vi.fn(),
  findWalletAccountByAppUserId: vi.fn(),
  getWalletOverviewData: vi.fn(),
  listAdminWalletData: vi.fn(),
  requestWalletCredit: vi.fn(),
  reviewWalletCreditRequest: vi.fn(),
  setPersistentAccountBan: vi.fn(),
}));

Object.defineProperty(window, "scrollTo", {
  writable: true,
  value: () => {},
});

Object.defineProperty(window, "matchMedia", {
  writable: true,
  value: (query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => {},
  }),
});
