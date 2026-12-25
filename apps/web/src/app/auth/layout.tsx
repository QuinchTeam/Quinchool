import { TanstackQueryProvider } from "@/shared/providers/tanstack-query-provider";

export default function AuthLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <TanstackQueryProvider>
      <main className="flex flex-1 items-center justify-center p-6">
        {children}
      </main>
    </TanstackQueryProvider>
  );
}
