import { fileURLToPath } from "node:url";
import { RuleTester } from "vite-plus/lint/plugins-dev";
import { describe, it } from "vite-plus/test";
import plugin from "../../lint/index.mjs";

RuleTester.describe = describe;
RuleTester.it = it;

function example(code, messageId, file = "hooks/use-jobs.query.ts") {
  const filename = fileURLToPath(
    new URL("../../../src/features/jobs/" + file, import.meta.url),
  );
  return messageId
    ? { filename, code, errors: [{ messageId }] }
    : { filename, code };
}

const component = "components/jobs.tsx";
const query =
  'import { useQuery, useQueryClient, queryOptions } from "@tanstack/react-query";';

new RuleTester().run("quinchool/server-state", plugin.rules["server-state"], {
  valid: [
    example(
      'import {mutationOptions} from "@tanstack/react-query"; mutationOptions({mutationFn:save})',
      undefined,
      "hooks/jobs.mutation.ts",
    ),
    example(
      'import {signOut} from "@/shared/clients/auth"; signOut()',
      undefined,
      "hooks/use-session.mutation.ts",
    ),
    example(
      'import {apiFetch} from "@/shared/observability/operation"; apiFetch(url)',
      undefined,
      "api/jobs.api.ts",
    ),
    example(
      'import {useJobs} from "../hooks/use-jobs.query"; const {refetch}=useJobs(); refetch(); save.mutate(data)',
      undefined,
      component,
    ),
    example(`${query} useQuery({ ...options, select: count });`),
    example(
      `${query} client.invalidateQueries({ queryKey: jobsOptions.queryKey }); client.setQueryData(keys.jobs(id), value);`,
    ),
    example(
      'import { useEffect } from "react"; useEffect(() => subscribe(listener), [listener]);',
    ),
    example(
      'import { load } from "../api/data"; import { queryOptions as options } from "@tanstack/react-query"; options({ queryKey: ["jobs"], queryFn: load });',
      undefined,
      "hooks/jobs.query.ts",
    ),
    example(
      'import { load } from "../api/data.server"; await load();',
      undefined,
      "components/jobs.server.tsx",
    ),
    example(
      'import { useMutation } from "@tanstack/react-query"; useMutation({ mutationFn: save });',
      undefined,
      "hooks/use-jobs.mutation.ts",
    ),
  ],
  invalid: [
    example(
      'import {useQuery as read} from "@tanstack/react-query"; read(options)',
      "hook",
      "hooks/use-jobs.mutation.ts",
    ),
    example(
      'import * as query from "@tanstack/react-query"; query.useMutation(options)',
      "hook",
      "hooks/use-jobs.workflow.ts",
    ),
    example(
      'import {useQueryClient} from "@tanstack/react-query"; useQueryClient()',
      "client",
      component,
    ),
    example(
      'import {queryOptions} from "@tanstack/react-query"; queryOptions({queryKey:keys.jobs})',
      "hook",
    ),
    example(
      'import {mutationOptions} from "@tanstack/react-query"; mutationOptions({mutationFn:save})',
      "hook",
    ),
    example(
      'import {signIn as login} from "@/shared/clients/auth"; login.email(values)',
      "auth",
      component,
    ),
    example(
      'import {apiFetch as request} from "@/shared/observability/operation"; request(url)',
      "transport",
      "hooks/use-jobs.mutation.ts",
    ),
    example(
      'import {save} from "../api/jobs.api"; save(values)',
      "transport",
      "hooks/use-jobs.workflow.ts",
    ),
    example("fetch(url)", "transport", "hooks/jobs.query.ts"),
    example(
      'import { useEffect as sync } from "react"; sync(() => { void fetch("/jobs"); }, []);',
      "effect",
    ),
    example(
      'import * as React from "react"; React.useLayoutEffect(() => { void window.fetch("/jobs"); }, []);',
      "effect",
    ),
    example(
      'import { list as load } from "../api/jobs"; useEffect(() => { async function run() { await load(); } run(); }, []);',
      "effect",
    ),
    example(
      'import { apiFetch as request } from "@/shared/observability/operation"; useEffect(() => request(url), []);',
      "effect",
    ),
    example(
      'import { save } from "../api/jobs"; const submit = () => save();',
      "transport",
      component,
    ),
    example(
      'import { useMutation as save } from "@tanstack/react-query"; save(options);',
      "hook",
      component,
    ),
    example(
      `${query} useQuery({ queryKey: ["jobs"], queryFn: load });`,
      "options",
    ),
    example(
      `${query} client.prefetchQuery({ queryKey: keys.jobs(id) });`,
      "options",
    ),
    example(
      `${query} client.invalidateQueries({ queryKey: ["jobs"] as const });`,
      "key",
    ),
    example(`${query} client.setQueryData(["jobs", id], next);`, "key"),
  ],
});
