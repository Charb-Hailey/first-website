import { AppShell } from "@/components/app-shell";

export default function NotebookLayout({ children }: { children: React.ReactNode }) {
  return <AppShell>{children}</AppShell>;
}
