// Re-mounts on every navigation, so each page comes into focus once (see .focus-pull in globals.css).
export default function Template({ children }: { children: React.ReactNode }) {
  return <div className="focus-pull">{children}</div>;
}
