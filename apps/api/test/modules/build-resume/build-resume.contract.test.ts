import * as assert from "node:assert/strict";
import { test } from "node:test";

import { buildResumeSchema } from "../../../src/modules/build-resume/build-resume.contract";

test("accepts either pasted requirements or an owned saved-job id", () => {
  assert.equal(
    buildResumeSchema.safeParse({
      jobRequirement: "Build TypeScript APIs",
      modelId: "gpt-oss-20b",
    }).success,
    true,
  );
  assert.equal(
    buildResumeSchema.safeParse({
      jobId: "job-1",
      modelId: "gpt-oss-20b",
    }).success,
    true,
  );
  assert.equal(
    buildResumeSchema.safeParse({
      jobId: "job-1",
      jobRequirement: "conflicting source",
      modelId: "gpt-oss-20b",
    }).success,
    false,
  );
});
