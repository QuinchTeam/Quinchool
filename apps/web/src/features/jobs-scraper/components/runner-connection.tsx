"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/shared/components/ui/button";
import { useApproveRunner } from "@/features/jobs-scraper/hooks/use-runners.mutation";
import {
  alertFolder,
  pairingUrl,
} from "@/features/jobs-scraper/constants/runner";
import { useSession } from "@/shared/clients/auth";

const stateKey = "quinchool:runner-connect";
const invalid =
  "Connection expired. Choose Connect device in Jobs Scraper to try again.";

type Connection = {
  state: string;
  challenge: string;
  name: string;
  providers: string;
  expires: number;
};

type Pairing =
  | { status: "start" }
  | { status: "invalid" }
  | { status: "review"; device: Connection }
  | { status: "finished"; message: string };

function readPairing(): Pairing {
  if (window.top !== window.self) return { status: "invalid" };
  const fragment = window.location.hash.slice(1);
  if (fragment === "start") return { status: "start" };

  // Only this tab can approve the challenge returned by the local runner.
  const data = new URLSearchParams(fragment);
  const state = data.get("state");
  if (!state || state !== sessionStorage.getItem(stateKey)) {
    return { status: "invalid" };
  }
  const result = data.get("result");
  const challenge = data.get("challenge") ?? "";
  const expires = Number(data.get("expires"));
  if (
    result === "review" &&
    /^[a-f0-9]{64}$/.test(challenge) &&
    expires > Date.now()
  ) {
    return {
      status: "review",
      device: {
        state,
        challenge,
        expires,
        name: data.get("name") || "This computer",
        providers: (data.get("providers") ?? "").split(",").join(", "),
      },
    };
  }
  let message = invalid;
  if (result === "connected")
    message =
      "Device connected. Close this tab and select your provider in Jobs Scraper.";
  if (result === "paired")
    message =
      "This computer is already paired. Check your devices in Jobs Scraper.";
  if (result === "failed")
    message =
      "The runner could not connect. Check your connection and try again.";
  return { status: "finished", message };
}

export function RunnerConnection() {
  const { data: session } = useSession();
  const approve = useApproveRunner();
  const started = useRef(false);
  const [pairing, setPairing] = useState(readPairing);
  const device = pairing.status === "review" ? pairing.device : undefined;

  useEffect(() => {
    if (started.current || window.top !== window.self) return;
    started.current = true;
    window.history.replaceState(
      window.history.state,
      "",
      window.location.pathname,
    );
    if (pairing.status === "start") {
      const state = crypto.randomUUID().replaceAll("-", "");
      sessionStorage.setItem(stateKey, state);
      window.location.replace(pairingUrl + "/connect?state=" + state);
    } else if (pairing.status === "finished") {
      sessionStorage.removeItem(stateKey);
    }
  }, [pairing.status]);

  useEffect(() => {
    if (!device || approve.isSuccess) return;
    const timer = setTimeout(() => {
      setPairing({ status: "invalid" });
      sessionStorage.removeItem(stateKey);
    }, device.expires - Date.now());
    return () => clearTimeout(timer);
  }, [device, approve.isSuccess]);

  return (
    <>
      {device ? (
        <>
          <div className="grid gap-2 text-sm">
            <strong>{device.name}</strong>
            <p>Detected {device.providers}.</p>
            <p>
              Connect to {session?.user.email ?? "your account"}? Selected
              agents use your subscriptions for searches. Scans send HTML from
              saved pages and alerts in {alertFolder} to Quinchool for parsing.
              You can revoke access in Jobs Scraper.
            </p>
          </div>
          <Button
            disabled={!session || approve.isSuccess}
            loading={approve.isPending}
            loadingText="Connecting…"
            onClick={() => {
              if (device.expires <= Date.now()) return;
              approve.mutate(device.challenge, {
                onSuccess: () =>
                  window.location.replace(
                    pairingUrl + "/finish?state=" + device.state,
                  ),
              });
            }}
          >
            Approve connection
          </Button>
          {approve.error ? <p role="alert">{approve.error.message}</p> : null}
        </>
      ) : (
        <p role="status">
          {pairing.status === "start"
            ? "Looking for the runner on this computer…"
            : pairing.status === "finished"
              ? pairing.message
              : invalid}
        </p>
      )}
      <Button
        nativeButton={false}
        variant="outline"
        render={
          <Link
            href="/jobs-scraper"
            onClick={() => sessionStorage.removeItem(stateKey)}
          />
        }
      >
        {device ? "Cancel" : "Back to Jobs Scraper"}
      </Button>
    </>
  );
}
