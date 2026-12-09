import { NextResponse, type NextRequest } from "next/server";
import { completeSignIn } from "@/server/auth/sign-in";

export async function GET(request: NextRequest) {
  // Read request data outside try/catch so Next.js' prerender interruption isn't swallowed.
  const params = request.nextUrl.searchParams;
  try {
    const result = await completeSignIn(params);
    const target = result.ok ? result.returnTo : `/login?error=${result.error}`;
    return NextResponse.redirect(new URL(target, request.url));
  } catch (error) {
    console.error("[auth] Sign-in callback failed", error);
    return NextResponse.redirect(new URL("/login?error=signin_failed", request.url));
  }
}
