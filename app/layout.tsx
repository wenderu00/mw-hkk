import type { Metadata, Viewport } from "next";
import { Bricolage_Grotesque, IBM_Plex_Mono, IBM_Plex_Sans, Noto_Sans_JP } from "next/font/google";
import "./globals.css";
import "./tema.css";
import { AppFrame } from "@/components/app/app-frame";
import { ThemeScript } from "@/components/ui/theme-toggle";
import { Toaster } from "@/components/ui/toast";
import { TooltipProvider } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

const bricolage = Bricolage_Grotesque({ subsets: ["latin"], weight: ["500", "700", "800"], variable: "--font-bricolage" });
const plexSans = IBM_Plex_Sans({ subsets: ["latin"], weight: ["400", "500", "600"], variable: "--font-plex-sans" });
const plexMono = IBM_Plex_Mono({ subsets: ["latin"], weight: ["400", "500"], variable: "--font-plex-mono" });
// A fonte japonesa vem em dezenas de pedaços. Sem preload, o navegador baixa só os que a tela usa.
const notoJp = Noto_Sans_JP({ weight: ["400", "500", "700"], variable: "--font-noto-jp", preload: false });

export const metadata: Metadata = {
  title: { default: "MW HKK: japonês por frases e digitação", template: "%s · MW HKK" },
  description: "Vocabulário japonês com frases de lacuna, repetição espaçada e treino de digitação.",
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: dark)", color: "#000000" },
    { media: "(prefers-color-scheme: light)", color: "#ffffff" },
  ],
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="pt-BR"
      suppressHydrationWarning
      className={cn(bricolage.variable, plexSans.variable, plexMono.variable, notoJp.variable)}
    >
      <head>
        <ThemeScript />
      </head>
      <body>
        <TooltipProvider>
          <AppFrame>{children}</AppFrame>
          <Toaster />
        </TooltipProvider>
      </body>
    </html>
  );
}
