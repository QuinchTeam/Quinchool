import Image from "next/image";
import type { ReactNode } from "react";

import {
  Card,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/shared/components/ui/card";
import { AuthDither } from "@/features/auth/components/auth-form-parts";
import type { AuthScene } from "@/features/auth/scenes/auth-scenes";

export function AuthHeader({
  title,
  description,
  scene,
}: {
  title: string;
  description: string;
  scene: AuthScene;
}) {
  return (
    <CardHeader className="flex items-center gap-4">
      <AuthDither scene={scene} />
      <div className="grid gap-0.5">
        <CardTitle>{title}</CardTitle>
        <CardDescription>{description}</CardDescription>
      </div>
    </CardHeader>
  );
}

export function AuthContainer({ children }: { children: ReactNode }) {
  return (
    <div className="flex w-full max-w-md flex-col items-center gap-6">
      <div className="flex items-center gap-2">
        <Image
          src="/quinchool-icon-v2.webp"
          alt=""
          width={40}
          height={40}
          className="size-10 shrink-0"
        />
        <span className="font-display text-xl font-bold uppercase">
          Quinchool
        </span>
      </div>
      <Card className="w-full">{children}</Card>
    </div>
  );
}
