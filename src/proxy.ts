import { NextResponse, type NextRequest } from "next/server";

// Quick check only: no session cookie means go to the login page.
// The real check (decrypting the cookie) happens in every page and Server Action.
export function proxy(request: NextRequest) {
  if (!request.cookies.has("portfolio_session")) {
    return NextResponse.redirect(new URL("/login", request.url));
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!login|api/health|_next/static|_next/image|favicon.ico|icon.svg$|apple-icon.png$).*)"],
};
