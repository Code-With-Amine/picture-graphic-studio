import type { NextRequest } from "next/server";
import { updateSession } from "@/lib/supabase/proxy";

export async function proxy(request: NextRequest) {
  return updateSession(request);
}

export const config = {
  // Only the administrator area uses cookie sessions. The storefront is public
  // and anonymous, so it never pays for this hop.
  matcher: ["/admin/:path*"],
};
