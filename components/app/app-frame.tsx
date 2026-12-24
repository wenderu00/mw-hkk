"use client";

import { ChartColumn, Flame, House, Keyboard, MessageSquareText, Settings, Target } from "lucide-react";
import NextLink from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { BrowserOnly } from "@/components/app/browser-only";
import {
  AppShell,
  AppShellBody,
  AppShellHeader,
  AppShellMain,
  AppShellNav,
  AppShellNavGroup,
  AppShellNavItem,
  AppShellSidebar,
} from "@/components/ui/app-shell";
import { Badge } from "@/components/ui/badge";
import { LogoBlock } from "@/components/ui/logo-block";
import { ThemeToggle } from "@/components/ui/theme-toggle";
import { useSettings, useToday } from "@/lib/hooks";

const navigation = [
  { href: "/", label: "Início", icon: <House /> },
  { href: "/estudar", label: "Estudar", icon: <MessageSquareText /> },
  { href: "/digitar", label: "Digitar", icon: <Keyboard /> },
  { href: "/progresso", label: "Progresso", icon: <ChartColumn /> },
  { href: "/ajustes", label: "Ajustes", icon: <Settings /> },
];

function TodayBadges() {
  const today = useToday();
  const settings = useSettings();
  if (!today || !settings) return null;
  const reviews = today.day?.reviews ?? 0;
  const met = reviews >= settings.dailyGoal;
  return (
    <>
      <Badge tone={today.streak > 0 ? "accent" : "neutral"}>
        <Flame aria-hidden="true" />
        {today.streak} {today.streak === 1 ? "dia" : "dias"}
        <span className="sr-only"> {today.streak === 1 ? "seguido" : "seguidos"} de estudo</span>
      </Badge>
      <Badge tone={met ? "success" : "neutral"}>
        <Target aria-hidden="true" />
        {reviews}/{settings.dailyGoal}
        <span className="sr-only"> frases da meta de hoje</span>
      </Badge>
    </>
  );
}

export function AppFrame({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  return (
    <AppShell mobileNav="bottom">
      <AppShellSidebar
        brand={
          <LogoBlock asChild size="sm">
            <NextLink href="/" aria-label="MW HKK, início">
              HKK
            </NextLink>
          </LogoBlock>
        }
      >
        <AppShellNav>
          <AppShellNavGroup>
            {navigation.map((item) => (
              <AppShellNavItem
                key={item.href}
                asChild
                label={item.label}
                icon={item.icon}
                active={item.href === "/" ? pathname === "/" : pathname.startsWith(item.href)}
              >
                <NextLink href={item.href} />
              </AppShellNavItem>
            ))}
          </AppShellNavGroup>
        </AppShellNav>
      </AppShellSidebar>
      <AppShellBody>
        <AppShellHeader>
          <div className="ml-auto flex items-center gap-3">
            <BrowserOnly>
              <TodayBadges />
            </BrowserOnly>
            <ThemeToggle className="hidden md:inline-flex" />
          </div>
        </AppShellHeader>
        <AppShellMain>
          <div className="mx-auto w-full max-w-content">{children}</div>
        </AppShellMain>
      </AppShellBody>
    </AppShell>
  );
}
