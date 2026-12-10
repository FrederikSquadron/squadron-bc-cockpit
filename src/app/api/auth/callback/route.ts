import { NextResponse, type NextRequest } from "next/server";
import { adminConsentRedirectPath, parseAdminConsentResponse } from "@/server/auth/admin-consent";
import { completeSignIn } from "@/server/auth/sign-in";

export async function GET(request: NextRequest) {
  // Read request data outside try/catch so Next.js' prerender interruption isn't swallowed.
  const params = request.nextUrl.searchParams;

  // Admin consent in a customer tenant returns here too; it is not a sign-in.
  const consent = parseAdminConsentResponse(params);
  if (consent) {
    return NextResponse.redirect(new URL(adminConsentRedirectPath(consent), request.url));
  }

  try {
    const result = await completeSignIn(params);
    const target = result.ok ? result.returnTo : `/login?error=${result.error}`;
    return NextResponse.redirect(new URL(target, request.url));
  } catch (error) {
    console.error("[auth] Sign-in callback failed", error);
    return NextResponse.redirect(new URL("/login?error=signin_failed", request.url));
  }
}
