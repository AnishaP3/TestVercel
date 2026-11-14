import { NextResponse, type NextRequest } from "next/server";

/**
 * Early redirect for signed-out visitors on app routes. The session cookie is only a hint — every API call
 * is independently authenticated by the API with the bearer token; this just avoids rendering an empty shell.
 */
const PROTECTED_PREFIXES = ["/dashboard", "/onboarding", "/settings", "/notifications", "/admin", "/teams/new", "/matches/new", "/tournaments/new", "/players/me"];
const AUTH_PAGES = ["/auth/login", "/auth/register"];

export function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;
  const token = req.cookies.get("sc_token")?.value;
  const isProtected = PROTECTED_PREFIXES.some((p) => pathname === p || pathname.startsWith(`${p}/`)) || /^\/matches\/[^/]+\/score/.test(pathname);
  if (isProtected && !token) {
    const url = req.nextUrl.clone();
    url.pathname = "/auth/login";
    url.searchParams.set("next", pathname);
    return NextResponse.redirect(url);
  }
  if (token && AUTH_PAGES.includes(pathname)) {
    const url = req.nextUrl.clone();
    url.pathname = "/dashboard";
    url.search = "";
    return NextResponse.redirect(url);
  }
  return NextResponse.next();
}

export const config = { matcher: ["/((?!api|_next/static|_next/image|favicon.ico|icon.svg|robots.txt|sitemap.xml).*)"] };
