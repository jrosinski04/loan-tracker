import { createServerClient } from "@supabase/ssr";
import { NextResponse } from "next/server";

function clearSupabaseAuthCookies(request) {
  const authCookies = request.cookies
    .getAll()
    .filter(({ name }) => /^sb-.+-auth-token(?:\.\d+)?$/.test(name));

  authCookies.forEach(({ name }) => request.cookies.delete(name));

  const response = NextResponse.next({ request });
  authCookies.forEach(({ name }) => response.cookies.delete(name));
  return response;
}

export async function refreshSupabaseSession(request) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

  if (!url || !key) {
    throw new Error(
      "Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY in web/.env.local."
    );
  }

  let response = NextResponse.next({ request });
  const supabase = createServerClient(url, key, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet, headers) {
        cookiesToSet.forEach(({ name, value }) => {
          request.cookies.set(name, value);
        });
        response = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) => {
          response.cookies.set(name, value, options);
        });
        Object.entries(headers).forEach(([name, value]) => {
          response.headers.set(name, value);
        });
      },
    },
  });

  const { error } = await supabase.auth.getClaims();
  if (error?.code === "refresh_token_not_found") {
    return clearSupabaseAuthCookies(request);
  }

  if (
    error &&
    error.name !== "AuthSessionMissingError" &&
    error.name !== "AuthInvalidJwtError"
  ) {
    throw error;
  }

  return response;
}
