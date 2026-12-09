import { NextResponse, type NextRequest } from "next/server";
import { startSignIn } from "@/server/auth/sign-in";

export async function GET(request: NextRequest) {
  // Read request data outside try/catch so Next.js' prerender interruption isn't swallowed.
  const returnTo = request.nextUrl.searchParams.get("returnTo");
  try {
    const authorizeUrl = await startSignIn(returnTo);
    return NextResponse.redirect(authorizeUrl);
  } catch (error) {
    console.error("[auth] Could not start sign-in", error);
    return NextResponse.redirect(new URL("/login?error=config", request.url));
  }
}
