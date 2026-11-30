import "./Layout.css";
import { AppShell } from "../components/crm/AppShell";
import { AuthGate } from "../components/crm/AuthGate";
import { PageLoading } from "../components/PageLoading";
import { startPwa } from "../src/pwa/client";

// A „telepíthető” jelzést (beforeinstallprompt) a böngésző egyszer, rögtön a
// betöltés után küldi – már a bejelentkezés előtt figyelni kell, különben a
// Telepítés gomb lemaradna róla.
if (typeof window !== "undefined") startPwa();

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
