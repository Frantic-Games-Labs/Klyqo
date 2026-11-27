import { notFound } from "next/navigation";
import AdminStudio from "@/components/AdminStudio";
import { isClientIpAllowed, verifyPortalGate } from "@/lib/admin-auth";

export const dynamic = "force-dynamic";

export const metadata = {
  robots: { index: false, follow: false },
};

export default async function SecretPortalPage(context: {
  params: Promise<{ gate: string }>;
}) {
  const { gate } = await context.params;
  if (!verifyPortalGate(gate) || !(await isClientIpAllowed())) {
    notFound();
  }
  return <AdminStudio gate={gate} />;
}
