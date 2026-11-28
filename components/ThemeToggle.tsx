import { useState } from "react";
import { MoonIcon, SunIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useMounted } from "@/src/hooks/use-mounted";
import { applyTheme, type Theme } from "@/src/theme";

function readCurrentTheme(): Theme {
  return document.documentElement.classList.contains("dark") ? "dark" : "light";
}

export function ThemeToggle() {
  const mounted = useMounted();
  const [override, setOverride] = useState<Theme | null>(null);

  if (!mounted) {
    return (
      <Button
        variant="ghost"
        size="icon"
        aria-label="Toggle theme"
        disabled
        className="text-muted-foreground hover:text-foreground hover:bg-black/5 dark:hover:bg-white/8"
      >
        <SunIcon className="size-5" />
      </Button>
    );
  }

  // `override` reflects a user click; absent that, read whatever the +Head.tsx
  // bootstrap script already applied to <html> before hydration.
  const theme: Theme = override ?? readCurrentTheme();

  const toggle = () => {
    const next: Theme = theme === "dark" ? "light" : "dark";
    applyTheme(next);
    setOverride(next);
  };

  return (
    <Button
      variant="ghost"
      size="icon"
      aria-label="Toggle theme"
      onClick={toggle}
      className="text-muted-foreground hover:text-foreground hover:bg-black/5 dark:hover:bg-white/8"
    >
      {theme === "dark" ? <SunIcon className="size-5" /> : <MoonIcon className="size-5" />}
    </Button>
  );
}
