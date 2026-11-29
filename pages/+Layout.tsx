import "./Layout.css";
import { AppShell } from "../components/crm/AppShell";
import { AuthGate } from "../components/crm/AuthGate";
import { PageLoading } from "../components/PageLoading";

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <PageLoading />
      <AuthGate>
        <AppShell>{children}</AppShell>
      </AuthGate>
    </>
  );
}
