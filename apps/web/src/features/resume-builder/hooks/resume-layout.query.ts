import { queryOptions } from "@tanstack/react-query";
import { requestResumeLayout } from "../api/resume-layout.api";

export const resumeLayoutOptions = queryOptions({
  queryKey: ["career-profile", "resume-layout"],
  queryFn: ({ signal }) => requestResumeLayout({ signal }),
});
