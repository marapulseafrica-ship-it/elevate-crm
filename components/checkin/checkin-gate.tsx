"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { CheckinForm } from "./checkin-form";

interface Props {
  restaurantName: string;
  logoUrl: string | null;
  apiKey: string;
  slug: string;
  locationEnabled: boolean;
  invite?: { code: string; by: string; percent: number; scope: string } | null;
}

const sessionKey = (slug: string) => `elevate_menu_session_${slug}`;

export function CheckinGate(props: Props) {
  const router = useRouter();

  useEffect(() => {
    try {
      const raw = localStorage.getItem(sessionKey(props.slug));
      if (!raw) return;
      const session = JSON.parse(raw) as { pass?: string; expiresAt: number };
      if (session.pass && session.expiresAt > Date.now()) {
        router.replace(`/menu/${props.slug}?t=${encodeURIComponent(session.pass)}`);
      } else {
        localStorage.removeItem(sessionKey(props.slug));
      }
    } catch {}
  }, [props.slug, router]);

  return <CheckinForm {...props} />;
}
