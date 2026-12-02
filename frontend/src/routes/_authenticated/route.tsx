import { createFileRoute, Outlet, redirect } from "@tanstack/react-router";
import { getMySession, type SessionInfo } from "@/lib/session.functions";

export const Route = createFileRoute("/_authenticated")({
  ssr: false,
  beforeLoad: async ({ location, context }) => {
    // 1. SSR Guard: The server in Node/Nitro has no access to client cookies/session.
    // Allow the route to hydrate on the client without premature server-side redirection.
    if (typeof window === "undefined") {
      return;
    }

    // 2. Client verification (reuse React Query cache briefly so page transitions don't race /auth/me)
    let session: SessionInfo | null = null;
    try {
      const qc = (context as any)?.queryClient;
      if (qc) {
        session = await qc.ensureQueryData({
          queryKey: ["session"],
          queryFn: () => getMySession(),
          staleTime: 30_000,
        });
      } else {
        session = await getMySession();
      }
    } catch {
      session = null;
    }

    if (session && session.email) {
      // Guard: Non-staff clients cannot access studio administration panels
      if (location.pathname.startsWith("/studio") && !session.isStaff) {
        throw redirect({
          to: "/profile",
        });
      }

      const userId = session.userId || (session as any).id || "usr_owner_principal";
      return {
        session,
        user: {
          id: userId,
          email: session.email,
          user_metadata: { full_name: session.fullName },
        },
      };
    }

    // Unauthenticated or expired access strictly redirects to login page
    let isExpired = false;
    try {
      if (sessionStorage.getItem("rads_session_expired") === "1") {
        isExpired = true;
      }
    } catch {}

    throw redirect({
      to: "/auth",
      search: {
        redirect: location.pathname || "/studio/media",
        ...(isExpired ? { expired: "1" } : {}),
      },
    });
  },
  component: () => <Outlet />,
});

