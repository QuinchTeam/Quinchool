import { queryOptions } from "@tanstack/react-query";
import { fetchCareerProfile } from "../api/career-profile.api";

export const careerProfileOptions = queryOptions({
  queryKey: ["career-profile"],
  queryFn: ({ signal }) => fetchCareerProfile({ signal }),
});
