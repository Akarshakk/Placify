// Throwaway dev-only test page (auth, identity linking, API calls). 404 in production.
import { notFound } from "next/navigation";
import { env } from "@/lib/env";
import DevClient from "./dev-client";

export default function DevPage() {
  if (process.env.NODE_ENV === "production") notFound();
  return <DevClient supabaseUrl={env.NEXT_PUBLIC_SUPABASE_URL} anonKey={env.NEXT_PUBLIC_SUPABASE_ANON_KEY} appUrl={env.APP_URL} />;
}
