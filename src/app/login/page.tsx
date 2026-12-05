import { redirect } from "next/navigation";
import { getCurrentOwner } from "@/lib/auth/session";
import { LoginForm } from "@/components/LoginForm";

export const dynamic = "force-dynamic";

export default async function LoginPage() {
  const owner = await getCurrentOwner();
  if (owner) {
    redirect("/");
  }

  return <LoginForm />;
}
