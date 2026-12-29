import type { Metadata, Viewport } from "next";
import "./globals.css";
import RegisterSW from "@/components/RegisterSW";
import KeepFullScreen from "@/components/KeepFullScreen";

// The preview card WhatsApp, Telegram, X and LinkedIn show when someone shares a PassPal link.
const shareTitle = "PassPal - Study smarter, pass your exams";
const shareText = "The AI study partner for Nigerian university students: your class's handouts and past questions, Kiki the AI tutor, and verified tutors.";
const shareImage = { url: "/og.jpg", width: 1200, height: 630, alt: "PassPal: Study smarter. Pass your exams." };

export const metadata: Metadata = {
  metadataBase: new URL("https://passpal.ng"),
  title: "PassPal - Study smarter, pass your exams",
  description: "Quizzes from your notes, essay marking, past questions, study buddies and tutors. With Kiki the parrot.",
  openGraph: { type: "website", siteName: "PassPal", url: "/", locale: "en_NG", title: shareTitle, description: shareText, images: [shareImage] },
  twitter: { card: "summary_large_image", title: shareTitle, description: shareText, images: [shareImage] },
  manifest: "/manifest.json",
  icons: { icon: "/favicon.png", apple: "/apple-touch-icon.png" },
  appleWebApp: { capable: true, statusBarStyle: "default", title: "PassPal" },
};

export const viewport: Viewport = {
  width: "device-width", initialScale: 1, viewportFit: "cover", themeColor: "#F2F5F8",
};

// Runs before the page paints, so the saved theme shows straight away with no white flash.
const themeScript = `(function(){try{var s=localStorage,t=s.getItem('pp-theme')||'auto',a=s.getItem('pp-accent')||'green',h=document.documentElement;
var d=t==='dark'||(t==='auto'&&matchMedia('(prefers-color-scheme: dark)').matches);h.dataset.theme=d?'dark':'light';h.dataset.accent=a;
if(s.getItem('pp-motion'))h.dataset.motion='reduce';if(s.getItem('pp-text'))h.dataset.text='lg';}catch(e){}})();`;

// Keeps Chrome's "install this app" offer for our own Install button (src/lib/install.ts). Caught here, before
// the page finishes loading, because the browser may offer it before React is ready.
const installScript = `addEventListener('beforeinstallprompt',function(e){e.preventDefault();window.__ppBip=e;dispatchEvent(new Event('pp-install'))});
addEventListener('appinstalled',function(){window.__ppBip=null;dispatchEvent(new Event('pp-install'))});`;

// React listens for "an animation finished one round" on every page, though PassPal never uses it. That one listener makes the
// browser wake the processor at every round of every moving part, 40 times a second on Home, which made Home lag and the tabs
// open slowly. So it's never attached, and the graphics chip moves things alone. (If a page ever needs onAnimationIteration, remove this.)
const calmScript = `(function(){var p=EventTarget.prototype,a=p.addEventListener;p.addEventListener=function(t){if(t==='animationiteration'||t==='webkitAnimationIteration')return;return a.apply(this,arguments)}})();`;

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" data-theme="light" data-accent="green" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
        <script dangerouslySetInnerHTML={{ __html: installScript }} />
        <script dangerouslySetInnerHTML={{ __html: calmScript }} />
      </head>
      <body>
        <div className="app">{children}</div>
        <RegisterSW />
        <KeepFullScreen />
      </body>
    </html>
  );
}
