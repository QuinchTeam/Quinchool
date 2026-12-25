"use client";

import dynamic from "next/dynamic";

export const ConnectRunner = dynamic(
  () => import("./runner-connection").then((module) => module.RunnerConnection),
  {
    ssr: false,
    loading: () => (
      <p role="status">Looking for the runner on this computer…</p>
    ),
  },
);
