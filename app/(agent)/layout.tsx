import { redirect } from "next/navigation";

// The agent portal lives in the admin app now (pipeline, call proof, demos, earnings).
export default function AgentLayout(_: { children: React.ReactNode }) {
  redirect("https://elevate-admin-rose.vercel.app/agent");
}
