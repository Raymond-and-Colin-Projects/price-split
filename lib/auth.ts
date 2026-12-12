import "server-only";
import { createClient } from "@/lib/supabase/server";
import type { Profile } from "@/lib/types";

export interface AuthUserSummary {
  id: string;
  email: string | null;
  isAnonymous: boolean;
}

export async function getCurrentUser(): Promise<AuthUserSummary | null> {
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getClaims();
  if (error || !data?.claims?.sub) {
    return null;
  }

  const claims = data.claims as Record<string, unknown>;
  return {
    id: String(claims.sub),
    email: typeof claims.email === "string" && claims.email.length > 0 ? claims.email : null,
    isAnonymous: claims.is_anonymous === true,
  };
}

export async function getCurrentProfile(): Promise<{
  user: AuthUserSummary;
  profile: Profile;
} | null> {
  const user = await getCurrentUser();
  if (!user) return null;

  const supabase = await createClient();
  const { data } = await supabase
    .from("profiles")
    .select("*")
    .eq("id", user.id)
    .maybeSingle();

  if (data) {
    return { user, profile: data };
  }

  // Fallback self-heal if profile row wasn't created yet
  const fallbackName = user.email ? user.email.split("@")[0] : "Guest";
  const { data: created } = await supabase
    .from("profiles")
    .upsert({
      id: user.id,
      display_name: fallbackName,
      is_anonymous: user.isAnonymous,
    })
    .select("*")
    .single();

  if (!created) return null;
  return { user, profile: created };
}
