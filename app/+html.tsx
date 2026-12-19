import { ScrollViewStyleReset } from "expo-router/html";
import type { PropsWithChildren } from "react";

const TRIOEVO_CRAFT_CSS = `
:root {
  color-scheme: light;
}
html, body {
  background-color: #F3EAD8;
  color: #362920;
  -webkit-font-smoothing: antialiased;
  -moz-osx-font-smoothing: grayscale;
}
button, [role="button"] {
  touch-action: manipulation;
  -webkit-tap-highlight-color: transparent;
}
:where(a, button, input, select, textarea, summary, [tabindex], [role="button"]):focus-visible {
  outline: 2px solid #2A2420;
  outline-offset: 3px;
}
.paper-sticker-outline {
  filter:
    drop-shadow(2px 0 0 #FBF8F1)
    drop-shadow(-2px 0 0 #FBF8F1)
    drop-shadow(0 2px 0 #FBF8F1)
    drop-shadow(0 -2px 0 #FBF8F1)
    drop-shadow(1.5px 1.5px 0 #FBF8F1)
    drop-shadow(-1.5px 1.5px 0 #FBF8F1)
    drop-shadow(1.5px -1.5px 0 #FBF8F1)
    drop-shadow(-1.5px -1.5px 0 #FBF8F1)
    drop-shadow(0 3px 4px rgba(54, 41, 32, 0.24));
}
.paper-shadow-soft {
  box-shadow:
    0 4px 10px rgba(54, 41, 32, 0.14),
    0 1px 2px rgba(54, 41, 32, 0.1);
}
.paper-hover-lift {
  translate: 0 0;
}
@media (hover: hover) and (pointer: fine) {
  @media (prefers-reduced-motion: no-preference) {
    .paper-hover-lift {
      transition: translate 120ms cubic-bezier(0.33, 1, 0.68, 1);
    }
    .paper-hover-lift:hover {
      translate: 0 -2px;
    }
  }
}
@media (prefers-reduced-motion: reduce) {
  html {
    scroll-behavior: auto;
  }
  ::view-transition-group(*),
  ::view-transition-old(*),
  ::view-transition-new(*) {
    animation: none !important;
  }
}
`.trim();

export default function Root({ children }: PropsWithChildren) {
  return (
    <html lang="en">
      <head>
        <meta charSet="utf-8" />
        <meta httpEquiv="X-UA-Compatible" content="IE=edge" />
        <meta
          name="viewport"
          content="width=device-width, initial-scale=1, shrink-to-fit=no, viewport-fit=cover, interactive-widget=resizes-content"
        />

        {/* Page <title> is populated via expo-router/head in app/_layout.tsx so static HTML emits a single non-empty <title> */}
        <meta
          name="description"
          content="Spot 3-card trios to fire explosive combos, parry boss attacks, and awaken 180+ weapon evolutions in a fast pattern-matching roguelike."
        />
        <link rel="canonical" href="https://trioevo.com/" />

        {/* Open Graph social preview */}
        <meta property="og:title" content="TrioEvo — Pattern-Matching Roguelike" />
        <meta
          property="og:description"
          content="Spot 3-card trios to fire explosive combos, parry boss attacks, and awaken 180+ weapon evolutions in a fast pattern-matching roguelike."
        />
        <meta property="og:type" content="website" />
        <meta property="og:site_name" content="TrioEvo" />
        <meta property="og:url" content="https://trioevo.com/" />
        <meta property="og:image" content="https://trioevo.com/og-hero.png" />
        <meta property="og:image:width" content="1200" />
        <meta property="og:image:height" content="630" />
        <meta property="og:image:type" content="image/png" />
        <meta
          property="og:image:alt"
          content="TrioEvo — Orange Tabby hero and glowing Circle, Triangle, and Bolt cards erupting in an explosive combo starburst"
        />

        {/* Twitter Card */}
        <meta name="twitter:card" content="summary_large_image" />
        <meta name="twitter:title" content="TrioEvo — Pattern-Matching Roguelike" />
        <meta
          name="twitter:description"
          content="Spot 3-card trios to fire explosive combos, parry boss attacks, and awaken 180+ weapon evolutions in a fast pattern-matching roguelike."
        />
        <meta name="twitter:image" content="https://trioevo.com/og-hero.png" />

        <link rel="manifest" href="/manifest.json" />

        {/* Apple touch icons for iOS */}
        <link rel="apple-touch-icon" sizes="180x180" href="/icons/apple-touch-icon.png" />
        <meta name="apple-mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-status-bar-style" content="default" />
        <meta name="apple-mobile-web-app-title" content="TrioEvo" />

        {/* Theme color for mobile browsers */}
        <meta name="theme-color" content="#F3EAD8" />

        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: JSON.stringify({
              "@context": "https://schema.org",
              "@type": "VideoGame",
              name: "TrioEvo",
              url: "https://trioevo.com/",
              image: "https://trioevo.com/og-hero.png",
              description:
                "TrioEvo is a 100% free, offline-first pattern-matching roguelike for Web, iOS, and Android where players spot 3-card trios to fire 60+ Armory weapons, awaken 180+ weapon evolutions, parry bosses, and rescue 14 cute animal fighters — solo or in online Co-Op.",
              genre: ["Puzzle", "Roguelike", "Card Game"],
              playMode: ["SinglePlayer", "CoOp", "MultiPlayer"],
              operatingSystem: "Web, iOS, Android",
              applicationCategory: "Game",
              accessibilityFeature: ["colorblindSafePalette", "highContrastDisplay"],
              offers: {
                "@type": "Offer",
                price: "0",
                priceCurrency: "USD",
              },
              author: {
                "@type": "Organization",
                name: "PlayAid LLC",
                url: "https://trioevo.com/about",
                duns: "150143418",
              },
              publisher: {
                "@type": "Organization",
                name: "PlayAid LLC",
                url: "https://trioevo.com/about",
                duns: "150143418",
              },
            }),
          }}
        />

        <style id="trioevo-craft-css" dangerouslySetInnerHTML={{ __html: TRIOEVO_CRAFT_CSS }} />

        <ScrollViewStyleReset />
      </head>
      <body style={{ backgroundColor: "#F3EAD8" }}>
        {children}
        <noscript>
          <main style={{ maxWidth: 680, margin: "40px auto", padding: "0 20px", fontFamily: "system-ui, sans-serif", color: "#362920" }}>
            <h1>TrioEvo by PlayAid LLC</h1>
            <p>
              TrioEvo is a free, offline-first pattern-matching roguelike developed and published by
              PlayAid LLC (San Francisco, California). Enable JavaScript to play TrioEvo directly in
              your browser, or explore our pages below:
            </p>
            <p>
              <a href="/about">About PlayAid LLC</a> &middot;{" "}
              <a href="/guide">TrioEvo Game Guide</a> &middot;{" "}
              <a href="/support">Player Support &amp; FAQ</a> &middot;{" "}
              <a href="/privacy">Privacy Policy</a>
            </p>
          </main>
        </noscript>
      </body>
    </html>
  );
}
