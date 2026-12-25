import { createHash, randomBytes } from "node:crypto";
import { createServer } from "node:http";
import { hostname } from "node:os";

const host = "127.0.0.1";

// Only browser navigations reach this listener. No CORS, CLI commands or listing data.
export function listenForPairing({
  web,
  providers,
  paired,
  connect,
  port = 43821,
}) {
  const name = hostname().slice(0, 80);
  let pending;
  let connecting = false;

  const server = createServer(async (request, response) => {
    response.setHeader("Cache-Control", "no-store");
    response.setHeader("Referrer-Policy", "no-referrer");
    response.setHeader(
      "Content-Security-Policy",
      "default-src 'none'; frame-ancestors 'none'",
    );
    if (
      request.method !== "GET" ||
      request.headers.host !== host + ":" + request.socket.localPort ||
      (request.headers["sec-fetch-dest"] &&
        request.headers["sec-fetch-dest"] !== "document")
    ) {
      response.writeHead(403).end();
      return;
    }
    const match = /^\/(connect|finish)\?state=([a-f0-9]{32})$/.exec(
      request.url,
    );
    if (!match) {
      response.writeHead(404).end();
      return;
    }
    const [, action, state] = match;
    const back = (result, fields = {}) => {
      const url = new URL("/jobs-scraper/connect", web);
      url.hash = new URLSearchParams({ result, state, ...fields }).toString();
      response.writeHead(303, { Location: url.href }).end();
    };

    if (paired()) return back("paired");
    if (connecting) return back("busy");
    if (action === "connect") {
      const verifier = randomBytes(32).toString("hex");
      const expires = Date.now() + 300_000;
      pending = { state, verifier, expires };
      return back("review", {
        challenge: createHash("sha256").update(verifier).digest("hex"),
        expires: String(expires),
        name,
        providers: providers.join(","),
      });
    }
    if (!pending || pending.state !== state || pending.expires <= Date.now())
      return back("expired");
    const { verifier } = pending;
    pending = undefined;
    connecting = true;
    try {
      await connect({ verifier, name, providers });
      back("connected");
    } catch {
      back("failed");
    } finally {
      connecting = false;
    }
  });
  server.listen(port, host);
  return server;
}
