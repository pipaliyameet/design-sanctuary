import { useEffect } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { getMySession, type SessionInfo } from "@/lib/session.functions";

export function useSession() {
  const queryClient = useQueryClient();

  useEffect(() => {
    if (typeof window === "undefined") return;
    const handleExpired = () => {
      queryClient.setQueryData(["session"], null);
      const path = window.location.pathname;
      if (path.startsWith("/studio") || path.startsWith("/profile")) {
        window.location.replace(`/auth?expired=1&redirect=${encodeURIComponent(path)}`);
      }
    };
    window.addEventListener("studio:session-expired", handleExpired);
    return () => window.removeEventListener("studio:session-expired", handleExpired);
  }, [queryClient]);

  return useQuery<SessionInfo | null>({
    queryKey: ["session"],
    queryFn: () => getMySession(),
    staleTime: 60_000,
  });
}
