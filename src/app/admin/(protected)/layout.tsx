// src/app/admin/(protected)/layout.tsx
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { isAdminConfigured, verifyAdminToken } from "@/lib/adminAuth";

export default async function AdminProtectedLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  if (!isAdminConfigured()) {
    return (
      <div style={{ padding: 24 }}>
        <h1>ADMIN_PASSWORD not set</h1>
      </div>
    );
  }

  const cookieStore = await cookies();
  const token = cookieStore.get("admin_auth")?.value || "";
  const valid = verifyAdminToken(token);

  if (!valid) {
    redirect("/admin/auth");
  }

  return <>{children}</>;
}
