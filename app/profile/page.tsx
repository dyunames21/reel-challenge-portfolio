"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/utils/supabase/client";

export default function ProfileIndexPage() {
  const router = useRouter();

  useEffect(() => {
    supabase.auth.getUser().then(({ data: { user } }) => {
      if (!user) { router.replace("/login"); return; }
      supabase.from("profiles")
        .select("login_id")
        .eq("id", user.id)
        .single()
        .then(({ data }) => {
          if ((data as any)?.login_id) {
            router.replace(`/profile/${(data as any).login_id}`);
          } else {
            router.replace("/dashboard");
          }
        });
    });
  }, [router]);

  return null;
}
