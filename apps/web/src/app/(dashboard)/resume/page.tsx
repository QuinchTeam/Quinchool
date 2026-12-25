import type { Metadata } from "next";
import { redirect } from "next/navigation";

export const metadata: Metadata = { title: "Resume - Quinchool" };

export default function Page() {
  return redirect("/resume/resume-tailor");
}
