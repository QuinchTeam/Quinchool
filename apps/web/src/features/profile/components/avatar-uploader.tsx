"use client";

import { HiddenFileInput } from "@/shared/components/ui/input";
import { CameraIcon } from "@phosphor-icons/react/dist/ssr/Camera";
import Image from "next/image";
import { useRef } from "react";
import { toast } from "sonner";

import {
  Avatar,
  AvatarFallback,
  AvatarImage,
} from "@/shared/components/ui/avatar";
import { Button } from "@/shared/components/ui/button";
import { AppIcon } from "@/shared/components/ui/icon";
import { Spinner } from "@/shared/components/ui/spinner";
import { useUploadAvatar } from "@/features/profile/hooks/use-avatar.mutation";
import { AVATAR_ACCEPT } from "../constants/avatar";
import { initialsOf } from "@/shared/utils/initials";

export function AvatarUploader({
  image,
  name,
  onUploaded,
}: {
  image: string | null | undefined;
  name: string;
  onUploaded: () => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const upload = useUploadAvatar(() => {
    onUploaded();
    toast.success("Profile picture updated");
  });

  return (
    <>
      <Button
        control="avatar"
        type="button"
        onClick={() => input.current?.click()}
        disabled={upload.isPending}
        aria-label="Change profile picture"
      >
        <Avatar size="lg" className="data-[size=lg]:size-24">
          {image && (
            <AvatarImage
              src={image}
              render={
                <Image src={image} alt="" width={96} height={96} unoptimized />
              }
            />
          )}
          <AvatarFallback className="text-2xl">
            {initialsOf(name)}
          </AvatarFallback>
        </Avatar>
        <span className="absolute -right-0.5 -bottom-0.5 flex size-8 items-center justify-center rounded-full border-2 border-card bg-primary text-primary-foreground transition-transform group-hover:scale-110">
          {upload.isPending ? (
            <Spinner className="size-4" />
          ) : (
            <AppIcon icon={CameraIcon} className="size-4" />
          )}
        </span>
      </Button>
      <HiddenFileInput
        ref={input}
        accept={AVATAR_ACCEPT}
        onChange={(event) => {
          const file = event.target.files?.[0];
          // Reset so picking the same file again still fires onChange.
          event.target.value = "";
          if (!file) return;
          upload.mutate(file, {
            onError: (error) => toast.error(error.message),
          });
        }}
      />
    </>
  );
}
