import { createClient } from "@/lib/supabase/server";
import type { Restaurant } from "@/types/database";

export async function getCurrentRestaurant(): Promise<Restaurant | null> {
  const supabase = createClient();
  const { data: { user }, error: userError } = await supabase.auth.getUser();

  if (!user) {
    return null;
  }

  const { data, error } = await supabase
    .from("restaurants")
    .select("*")
    .eq("owner_user_id", user.id)
    .limit(1)
    .maybeSingle();

  if (error || !data) return null;
  return data as Restaurant;
}

