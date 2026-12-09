import { NextResponse, type NextRequest } from "next/server";
import { deleteCurrentSession } from "@/server/auth/session";

/**
 * POST only: the SameSite=Lax session cookie is not sent on cross-site POSTs,
 * so other sites cannot sign the user out. Signs out of this app only; the
 * Microsoft session stays, and the next sign-in shows the account picker.
 */
export async function POST(request: NextRequest) {
  try {
    await deleteCurrentSession();
  } catch (error) {
    console.error("[auth] Could not delete session", error);
  }
  return NextResponse.redirect(new URL("/login?signedOut=1", request.url), 303);
}
