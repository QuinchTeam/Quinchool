"use client";

import { LaptopIcon } from "@phosphor-icons/react/dist/ssr/Laptop";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { SectionCard } from "@/features/jobs-scraper/components/shared/section-card";
import { useApproveRunner } from "@/features/jobs-scraper/hooks/use-runners";
import { useSession } from "@/lib/auth-client";

const stateKey = "quinchool:runner-connect";
const local = "http://127.0.0.1:43821";
const invalid =
  "Connection expired. Choose Connect device in Jobs Scraper to try again.";

type Connection = {
  state: string;
  challenge: string;
  name: string;
  providers: string;
  expires: number;
};

export function ConnectRunner() {
  const { data: session } = useSession();
  const approve = useApproveRunner();
  const started = useRef(false);
  const [device, setDevice] = useState<Connection>();
  const [message, setMessage] = useState(
    "Looking for the runner on this computer…",
  );

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    if (window.top !== window.self) {
      setMessage(invalid);
      return;
    }
    const fragment = window.location.hash.slice(1);
    window.history.replaceState(
      window.history.state,
      "",
      window.location.pathname,
    );
    if (fragment === "start") {
      const state = crypto.randomUUID().replaceAll("-", "");
      sessionStorage.setItem(stateKey, state);
      window.location.replace(local + "/connect?state=" + state);
      return;
    }

    // Only this tab can approve the challenge returned by the local runner.
    const data = new URLSearchParams(fragment);
    const state = data.get("state");
    if (!state || state !== sessionStorage.getItem(stateKey)) {
      setMessage(invalid);
      return;
    }
    const result = data.get("result");
    const challenge = data.get("challenge") ?? "";
    const expires = Number(data.get("expires"));
    if (
      result === "review" &&
      /^[a-f0-9]{64}$/.test(challenge) &&
      expires > Date.now()
    ) {
      setDevice({
        state,
        challenge,
        expires,
        name: data.get("name") || "This computer",
        providers: (data.get("providers") ?? "").split(",").join(", "),
      });
      return;
    }
    sessionStorage.removeItem(stateKey);
    if (result === "connected" || result === "paired") {
      setMessage(
        result === "connected"
          ? "Device connected. Close this tab and select your provider in Jobs Scraper."
          : "This computer is already paired. Check your devices in Jobs Scraper.",
      );
    } else {
      setMessage(
        result === "failed"
          ? "The runner could not connect. Check your connection and try again."
          : invalid,
      );
    }
  }, []);

  useEffect(() => {
    if (!device || approve.isSuccess) return;
    const timer = setTimeout(() => {
      setDevice(undefined);
      setMessage(invalid);
      sessionStorage.removeItem(stateKey);
    }, device.expires - Date.now());
    return () => clearTimeout(timer);
  }, [device, approve.isSuccess]);

  return (
    <main className="mx-auto max-w-lg p-6">
      <SectionCard icon={LaptopIcon} title="Connect device">
        {device ? (
          <>
            <div className="grid gap-2 text-sm">
              <strong>{device.name}</strong>
              <p>Detected {device.providers}.</p>
              <p>
                Connect to {session?.user.email ?? "your account"}? Selected
                agents use your subscriptions for searches. HTML exports placed
                in the dedicated job-alerts folder are sent to Quinchool for
                parsing. You can revoke access in Jobs Scraper.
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
                      local + "/finish?state=" + device.state,
                    ),
                });
              }}
            >
              Approve connection
            </Button>
            {approve.error ? <p role="alert">{approve.error.message}</p> : null}
          </>
        ) : (
          <p role="status">{message}</p>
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
      </SectionCard>
    </main>
  );
}
