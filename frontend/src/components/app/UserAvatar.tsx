import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";

interface UserAvatarProps {
  avatarUrl?: string | null;
  name?: string | null;
  initials?: string;
  className?: string;
}

export function UserAvatar({ avatarUrl, name, initials, className }: UserAvatarProps) {
  const [imgError, setImgError] = useState(false);

  useEffect(() => {
    setImgError(false);
  }, [avatarUrl]);

  const fallbackText =
    initials ||
    (name && name.trim() ? name.trim().charAt(0).toUpperCase() : "U");

  if (avatarUrl && !imgError) {
    return (
      <div className={cn("overflow-hidden rounded-full shrink-0", className)}>
        <img
          src={avatarUrl}
          alt={name || "Profile"}
          referrerPolicy="no-referrer"
          onError={() => setImgError(true)}
          className="size-full object-cover"
        />
      </div>
    );
  }

  return (
    <div className={cn("flex items-center justify-center rounded-full shrink-0", className)}>
      {fallbackText}
    </div>
  );
}
