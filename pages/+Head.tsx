// https://vike.dev/Head

import logoUrl from "../assets/logo.svg";
import crmConfig from "../crm.config";
import { ICONS, themeColor } from "../src/pwa/manifest";
import { THEME_BOOTSTRAP_SCRIPT } from "../src/theme";

export function Head() {
  return (
    <>
      {/* Sets the dark/light class before first paint to avoid a flash of the wrong theme */}
      <script dangerouslySetInnerHTML={{ __html: THEME_BOOTSTRAP_SCRIPT }} />

      <link rel="icon" href={logoUrl} />
      {crmConfig.pwa.enabled && (
        <>
          {/* Telepíthető alkalmazás (PWA): a manifestet és a service workert a build készíti */}
          <link rel="manifest" href="/manifest.webmanifest" />
          <meta name="theme-color" content={themeColor(crmConfig)} />
          <link rel="apple-touch-icon" href={ICONS.apple} />
          <meta name="mobile-web-app-capable" content="yes" />
          <meta name="apple-mobile-web-app-capable" content="yes" />
          <meta
            name="apple-mobile-web-app-title"
            content={crmConfig.pwa.shortName ?? crmConfig.brand.name}
          />
        </>
      )}
      {/* Belső alkalmazás: ne indexeljék a keresők */}
      <meta name="robots" content="noindex, nofollow" />
    </>
  );
}
