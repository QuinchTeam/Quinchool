"use client";

import { useQuery } from "@tanstack/react-query";
import { careerProfileOptions } from "./career-profile.query";

export function useCareerProfile() {
  return useQuery(careerProfileOptions);
}
