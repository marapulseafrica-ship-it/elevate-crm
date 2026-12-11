import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
 
export async function updateSession(request: NextRequest) {
  // lets server layouts know which page is open (used to lock expired accounts)
  request.headers.set("x-pathname", request.nextUrl.pathname);
  let response = NextResponse.next({ request: { headers: request.headers } });
 
  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        get(name: string) {
          return request.cookies.get(name)?.value;
        },
        set(name: string, value: string, options: CookieOptions) {
          request.cookies.set({ name, value, ...options });
          response = NextResponse.next({ request: { headers: request.headers } });
          response.cookies.set({ name, value, ...options });
        },
        remove(name: string, options: CookieOptions) {
          request.cookies.set({ name, value: "", ...options });
          response = NextResponse.next({ request: { headers: request.headers } });
          response.cookies.set({ name, value: "", ...options });
        },
      },
    }
  );
 
  const { data: { user } } = await supabase.auth.getUser();
  const path = request.nextUrl.pathname;
 
  // agent-signup is always accessible — never redirect away, even if logged in
  if (path === "/agent-signup") return response;

  const isAuthRoute = path === "/login" || path === "/signup";
  const isProtectedRoute =
    path.startsWith("/dashboard") ||
    path.startsWith("/customers") ||
    path.startsWith("/campaigns") ||
    path.startsWith("/analytics") ||
    path.startsWith("/settings") ||
    path === "/menu" ||
    path.startsWith("/billing") ||
    path.startsWith("/help") ||
    path.startsWith("/notifications") ||
    path.startsWith("/referrals") ||
    path.startsWith("/staff-accounts") ||
    path.startsWith("/agent") ||
    path.startsWith("/sales-agents");
 
  // Not logged in + trying to visit a protected page → go to login
  if (!user && isProtectedRoute) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    return NextResponse.redirect(url);
  }
 
  // Logged in + visiting login/signup → go to dashboard
  if (user && isAuthRoute) {
    const url = request.nextUrl.clone();
    url.pathname = "/dashboard";
    return NextResponse.redirect(url);
  }
 
  // Logged in + visiting root → go to dashboard
  if (user && path === "/") {
    const url = request.nextUrl.clone();
    url.pathname = "/dashboard";
    return NextResponse.redirect(url);
  }
 
  // Not logged in + visiting root → go to login
  if (!user && path === "/") {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    return NextResponse.redirect(url);
  }
 
  return response;
}