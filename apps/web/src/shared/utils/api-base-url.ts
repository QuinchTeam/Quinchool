// Use localhost consistently; session cookies do not cross to 127.0.0.1.
export const API_BASE_URL = (
  process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3001"
).replace(/\/$/, "");
