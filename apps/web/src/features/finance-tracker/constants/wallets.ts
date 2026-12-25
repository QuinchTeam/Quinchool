export const WALLET_TYPES = {
  CASH: "Cash",
  EWALLET: "E-Wallet",
  TRADITIONAL_BANK: "Traditional Bank",
  DIGITAL_BANK: "Digital Bank",
} as const;

// Keep the dark-theme primary color first as the default wallet color.
export const WALLET_COLORS = [
  "#2ec4b6",
  "#3b82f6",
  "#8b5cf6",
  "#ec4899",
  "#f43f5e",
  "#f97316",
  "#f59e0b",
  "#22c55e",
];
