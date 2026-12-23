import { ScrollViewStyleReset } from "expo-router/html";
import type { PropsWithChildren } from "react";
import { themeCss } from "@/lib/theme";

const css = `${themeCss}
body{background:var(--bg)}
:focus-visible{outline:2px solid var(--primary)!important;outline-offset:2px}
input:focus-visible,textarea:focus-visible{outline:none!important}
@media (prefers-reduced-motion:reduce){*,*::before,*::after{animation-duration:.01ms!important;transition-duration:.01ms!important;scroll-behavior:auto!important}}`;
const early = `try{var t=localStorage.getItem("headroom.theme");if(t==="light"||t==="dark")document.documentElement.dataset.theme=t}catch(e){}`;

export default function Html({ children }: PropsWithChildren) {
  return (
    <html lang="en-CA" suppressHydrationWarning>
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
        <meta name="theme-color" media="(prefers-color-scheme: light)" content="#F3F6FB" />
        <meta name="theme-color" media="(prefers-color-scheme: dark)" content="#0F172A" />
        <ScrollViewStyleReset />
        <style dangerouslySetInnerHTML={{ __html: css }} />
        <script dangerouslySetInnerHTML={{ __html: early }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
