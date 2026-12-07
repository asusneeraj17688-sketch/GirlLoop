import crypto from "node:crypto";

import type { WalletCreditRequest, WalletTransaction } from "../lib/types";
import { AppError } from "./store";

type StagingTestWalletAccount = {
  email: string;
  userId: string;
  username: string;
  balanceInr: number;
  totalCreditedInr: number;
  totalDebitedInr: number;
};

type StagingTestWalletOverview = {
  balanceInr: number;
  totalCreditedInr: number;
  totalDebitedInr: number;
  pendingRequest: WalletCreditRequest | null;
  creditRequests: WalletCreditRequest[];
  transactions: WalletTransaction[];
};

const accounts = new Map<string, StagingTestWalletAccount>();
const requests = new Map<string, WalletCreditRequest>();
const transactions = new Map<string, WalletTransaction>();
const usedTestReferences = new Set<string>();

function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

function accountFor(input: { email: string; userId: string; username: string }) {
  const email = normalizeEmail(input.email);
  let account = accounts.get(email);
  if (!account) {
    account = {
      email,
      userId: input.userId,
      username: input.username,
      balanceInr: 0,
      totalCreditedInr: 0,
      totalDebitedInr: 0,
    };
    accounts.set(email, account);
  } else {
    account.userId = input.userId;
    account.username = input.username;
  }
  return account;
}

function requestsFor(email: string): WalletCreditRequest[] {
  return [...requests.values()]
    .filter((request) => request.userEmail === normalizeEmail(email))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

function transactionsFor(email: string): WalletTransaction[] {
  return [...transactions.values()]
    .filter((transaction) => {
      const account = accounts.get(normalizeEmail(email));
      return Boolean(account && transaction.userId === account.userId);
    })
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export function isStagingTestWalletRequestId(requestId: string): boolean {
  return requestId.startsWith("staging-test-credit:");
}

export function getStagingTestWalletOverview(input: {
  email: string;
  userId: string;
  username: string;
}): StagingTestWalletOverview {
  const account = accountFor(input);
  const creditRequests = requestsFor(account.email).slice(0, 10);
  return {
    balanceInr: account.balanceInr,
    totalCreditedInr: account.totalCreditedInr,
    totalDebitedInr: account.totalDebitedInr,
    pendingRequest: creditRequests.find((request) => request.status === "pending") ?? null,
    creditRequests,
    transactions: transactionsFor(account.email).slice(0, 50),
  };
}

export function requestStagingTestWalletCredit(input: {
  email: string;
  userId: string;
  username: string;
  amountInr: number;
  reason: string;
  utrNumber: string;
}): WalletCreditRequest {
  const amount = Number(input.amountInr);
  const reason = input.reason.trim();
  const utrNumber = input.utrNumber.trim().toUpperCase().replace(/\s+/g, "");

  if (!Number.isSafeInteger(amount) || amount < 1 || amount > 50000) {
    throw new AppError(
      400,
      "Enter a whole-number amount between ₹1 and ₹50,000.",
      "INVALID_AMOUNT",
    );
  }
  if (!/^TEST[A-Z0-9]{6,20}$/.test(utrNumber)) {
    throw new AppError(
      400,
      "Use a staging test reference beginning with TEST (10–24 letters or numbers).",
      "STAGING_TEST_REFERENCE_REQUIRED",
    );
  }
  if (reason.length < 3 || reason.length > 120) {
    throw new AppError(
      400,
      "Please provide a reason between 3 and 120 characters.",
      "INVALID_REASON",
    );
  }
  if (usedTestReferences.has(utrNumber)) {
    throw new AppError(
      409,
      "This staging test reference has already been submitted.",
      "DUPLICATE_UTR",
    );
  }

  const account = accountFor(input);
  const now = new Date().toISOString();
  const request: WalletCreditRequest = {
    id: `staging-test-credit:${crypto.randomUUID()}`,
    userEmail: account.email,
    userId: account.userId,
    username: account.username,
    amountInr: amount,
    reason: `STAGING TEST CREDIT — NO CASH VALUE | TEST REF: ${utrNumber} | ${reason}`,
    status: "pending",
    adminNote: "",
    reviewedByEmail: null,
    reviewedAt: null,
    createdAt: now,
  };

  usedTestReferences.add(utrNumber);
  requests.set(request.id, request);
  return request;
}

export function listStagingTestWalletAdminData(): {
  wallets: Array<{ userId: string; username: string; email: string; balanceInr: number }>;
  walletTransactions: WalletTransaction[];
  walletCreditRequests: WalletCreditRequest[];
} {
  return {
    wallets: [...accounts.values()].map((account) => ({
      userId: account.userId,
      username: account.username,
      email: account.email,
      balanceInr: account.balanceInr,
    })),
    walletTransactions: [...transactions.values()].sort((a, b) =>
      b.createdAt.localeCompare(a.createdAt),
    ),
    walletCreditRequests: [...requests.values()]
      .filter((request) => request.status === "pending")
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt)),
  };
}

export function reviewStagingTestWalletCreditRequest(input: {
  requestId: string;
  approve: boolean;
  adminNote?: string;
  adminEmail: string;
}): { request: WalletCreditRequest; balanceInr: number; transaction?: WalletTransaction } {
  const request = requests.get(input.requestId);
  if (!request) throw new AppError(404, "Staging test credit request not found.", "NOT_FOUND");
  if (request.status !== "pending") {
    throw new AppError(
      400,
      "This staging test credit request was already reviewed.",
      "ALREADY_REVIEWED",
    );
  }

  const account = accounts.get(request.userEmail);
  if (!account) throw new AppError(404, "Staging test wallet not found.", "NOT_FOUND");

  request.status = input.approve ? "approved" : "rejected";
  request.adminNote = (input.adminNote ?? "").trim().slice(0, 500);
  request.reviewedByEmail = normalizeEmail(input.adminEmail);
  request.reviewedAt = new Date().toISOString();

  if (!input.approve) {
    return { request, balanceInr: account.balanceInr };
  }

  account.balanceInr += request.amountInr;
  account.totalCreditedInr += request.amountInr;
  const transaction: WalletTransaction = {
    id: `staging-test-ledger:${crypto.randomUUID()}`,
    userId: account.userId,
    username: account.username,
    kind: "credit",
    purpose: "admin_adjustment",
    amountInr: request.amountInr,
    status: "succeeded",
    referenceId: request.id,
    utrNumber: null,
    description: "STAGING TEST CREDIT — NO CASH VALUE",
    createdAt: request.reviewedAt,
    reviewedAt: request.reviewedAt,
  };
  transactions.set(transaction.id, transaction);
  return { request, balanceInr: account.balanceInr, transaction };
}
