import { fileURLToPath } from "node:url";
import { RuleTester } from "vite-plus/lint/plugins-dev";
import { describe, it } from "vite-plus/test";
import plugin from "../../lint/index.mjs";

RuleTester.describe = describe;
RuleTester.it = it;

function example(path, code, ...errors) {
  const filename = fileURLToPath(
    new URL("../../../src/features/jobs/" + path, import.meta.url),
  );
  return errors.length
    ? { filename, code, errors: errors.map((messageId) => ({ messageId })) }
    : { filename, code };
}

const read = "export function useJobs(){return useQuery(options)}";
const save = "export function useSaveJob(){return useMutation(options)}";
new RuleTester().run("quinchool/hook-files", plugin.rules["hook-files"], {
  valid: [
    example("hooks/jobs.query.ts", "export const options=queryOptions({})"),
    example(
      "hooks/jobs.mutation.ts",
      "export const options=mutationOptions({})",
    ),
    example("hooks/use-jobs.query.ts", read),
    example("hooks/use-jobs.mutation.ts", save),
    example(
      "hooks/use-job.form.ts",
      "export function useJobForm(){const form=useForm(options); return {form,onSubmit}}",
    ),
    example(
      "hooks/use-job.workflow.ts",
      "export function useJob(){const jobs=useJobs();return {jobs}}",
    ),
    example(
      "hooks/use-filter.param.ts",
      "export function useFilter(){const params=useSearchParams();return [params,setFilter]}",
    ),
    example(
      "hooks/use-scan.selector.ts",
      "export function useIsScanning(){return useIsMutating(key)>0}",
    ),
    example(
      "hooks/use-scope.context.tsx",
      "export function useScope(){return useContext(Context)}",
    ),
    example(
      "store/use-jobs.store.ts",
      "export const useJobsStore=create()(()=>({}))",
    ),
    example("api/jobs.api.ts", "export function load(){return fetch(url)}"),
    example("api/load.server.ts", "export const load=cache(request)"),
    example(
      "../../shared/hooks/use-is-mobile.ts",
      "export function useIsMobile(){return useSyncExternalStore(subscribe,read)}",
    ),
  ],
  invalid: [
    example(
      "hooks/use-jobs.query.ts",
      "export function useFetchJobs(){return useQuery(options)}",
      "verb",
    ),
    example(
      "hooks/use-job.form.ts",
      "export function useJobForm(){const form=useForm();return form}",
      "shape",
    ),
    example(
      "hooks/use-scan.selector.ts",
      "export function useScan(){return true}",
      "subscription",
    ),
    example(
      "hooks/use-job.workflow.ts",
      "export function useJob(){const job=useJobs();return job}",
      "shape",
    ),
    example(
      "hooks/use-filter.param.ts",
      "export function useFilter(){const params=useSearchParams();return params}",
      "shape",
    ),
    example(
      "hooks/use-job.form.ts",
      "export function useJobForm(){const form=useForm();return {form}}",
      "shape",
    ),
    example(
      "hooks/use-jobs.query.ts",
      "export async function useJobs(){return useQuery(options)}",
      "result",
    ),
    example("hooks/use-jobs.ts", read, "filename"),
    example("hooks/useJobs.query.ts", read, "filename"),
    example("hooks/jobs.ts", read, "filename"),
    example(
      "store/jobs-store.ts",
      "export const useJobsStore=create()()",
      "filename",
    ),
    example(
      "store/use-jobs.store.ts",
      "export const useOtherStore=create()()",
      "name",
    ),
    example("api/jobs.ts", "export function load(){}", "filename"),
    example(
      "hooks/use-jobs.query.ts",
      "export function useJobs(){const {data}=useQuery(options);return {state:data}}",
      "result",
    ),
    example(
      "hooks/use-jobs.mutation.ts",
      "export function useJobUpload(){return useMutation(options)}",
      "verb",
    ),
    example(
      "hooks/use-jobs.query.ts",
      "export function useSaveJobs(){return useQuery(options)}",
      "verb",
    ),
    example(
      "hooks/use-job.workflow.ts",
      "export function useOther(){return {jobs:useJobs()}}",
      "name",
    ),
    example(
      "hooks/use-job.workflow.ts",
      "export function useJob(id){return useOther(id)}",
      "forward",
    ),
    example(
      "hooks/use-job.form.ts",
      "export function useJobForm(){return {form,onSubmit}}",
      "kind",
    ),
    example(
      "hooks/jobs.query.ts",
      "export const data=useState(1); queryOptions({})",
      "placement",
    ),
    example(
      "components/jobs.tsx",
      "function useJobs(){return useState(1)}",
      "placement",
    ),
    example(
      "hooks/use-jobs.query.ts",
      "export const options=queryOptions({})",
      "export",
    ),
  ],
});
