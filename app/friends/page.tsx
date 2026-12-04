import { SpecimenBanner } from "@/components/specimen-banner";
import { AddFriendForm, ProfileForm } from "@/components/friend-forms";
import { Button } from "@/components/ui/button";
import { getProfiles, profileName, type Profile } from "@/lib/profiles";
import { createClient } from "@/lib/supabase/server";
import { Lightbulb, NotebookPen } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { acceptFriendRequest, removeFriendship } from "./actions";

function Who({ p }: { p: Profile | undefined }) {
  return (
    <span>
      <span className="font-medium">{profileName(p)}</span>
      {p?.display_name && <span className="text-foreground/50"> @{p.username}</span>}
    </span>
  );
}

function timeAgo(iso: string) {
  const s = (Date.now() - new Date(iso).getTime()) / 1000;
  if (s < 3600) return `${Math.max(1, Math.round(s / 60))}m ago`;
  if (s < 86400) return `${Math.round(s / 3600)}h ago`;
  if (s < 86400 * 30) return `${Math.round(s / 86400)}d ago`;
  return new Date(iso).toLocaleDateString();
}

async function FriendsContent() {
  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  if (!claims?.claims) redirect("/auth/login");
  const me = claims.claims.sub;

  const { data: myProfile } = await supabase
    .from("profiles")
    .select("id, username, display_name")
    .eq("id", me)
    .maybeSingle();

  if (!myProfile) {
    return (
      <div className="flex flex-col gap-4 rounded-lg border p-5">
        <h2 className="text-lg font-semibold">Set up your profile</h2>
        <p className="text-sm text-foreground/70">
          Pick a username so friends can find you. Your email stays private — friends only see your username and
          display name. Nothing you&apos;ve written is shared until you choose <em>Friends</em> on an entry or idea.
        </p>
        <ProfileForm />
      </div>
    );
  }

  const [{ data: friendships }, { data: entries }, { data: ideas }] = await Promise.all([
    supabase.from("friendships").select("requester, addressee, status, created_at"),
    supabase
      .from("notebook_entries")
      .select("id, user_id, title, results, methods, body, updated_at")
      .neq("user_id", me)
      .eq("visibility", "friends")
      .order("updated_at", { ascending: false })
      .limit(30),
    supabase
      .from("ideas")
      .select("id, user_id, title, details, status, updated_at")
      .neq("user_id", me)
      .eq("visibility", "friends")
      .order("updated_at", { ascending: false })
      .limit(30),
  ]);

  const rows = friendships ?? [];
  const incoming = rows.filter((f) => f.status === "pending" && f.addressee === me);
  const outgoing = rows.filter((f) => f.status === "pending" && f.requester === me);
  const friends = rows.filter((f) => f.status === "accepted");
  const other = (f: { requester: string; addressee: string }) => (f.requester === me ? f.addressee : f.requester);

  const feed = [
    ...(entries ?? []).map((e) => ({
      kind: "entry" as const,
      id: e.id,
      user_id: e.user_id,
      title: e.title,
      preview: e.results || e.methods || e.body,
      updated_at: e.updated_at,
    })),
    ...(ideas ?? []).map((i) => ({
      kind: "idea" as const,
      id: i.id,
      user_id: i.user_id,
      title: i.title,
      preview: i.details,
      updated_at: i.updated_at,
    })),
  ]
    .sort((a, b) => b.updated_at.localeCompare(a.updated_at))
    .slice(0, 40);

  const profiles = await getProfiles(supabase, [...rows.map(other), ...feed.map((f) => f.user_id)]);

  return (
    <div className="grid gap-8 lg:grid-cols-[1fr_18rem]">
      <div className="flex flex-col gap-6 min-w-0">
        {incoming.length > 0 && (
          <div className="flex flex-col gap-2 rounded-lg border border-data-1/40 bg-data-1/5 p-4">
            <h2 className="font-semibold">Friend requests</h2>
            {incoming.map((f) => (
              <div key={f.requester} className="flex flex-wrap items-center gap-3 text-sm">
                <Who p={profiles.get(f.requester)} />
                <div className="ml-auto flex gap-2">
                  <form action={acceptFriendRequest.bind(null, f.requester)}>
                    <Button type="submit" size="sm">
                      Accept
                    </Button>
                  </form>
                  <form action={removeFriendship.bind(null, f.requester)}>
                    <Button type="submit" size="sm" variant="ghost">
                      Decline
                    </Button>
                  </form>
                </div>
              </div>
            ))}
          </div>
        )}

        <div className="flex flex-col gap-3">
          <h2 className="text-lg font-semibold">Shared with you</h2>
          {feed.length === 0 ? (
            <p className="rounded-lg border border-dashed p-8 text-center text-sm text-foreground/60">
              {friends.length
                ? "Your friends haven't shared anything yet."
                : "Add a friend to see the notebook entries and ideas they share with you."}
            </p>
          ) : (
            <ul className="flex flex-col divide-y rounded-lg border">
              {feed.map((item) => (
                <li key={`${item.kind}-${item.id}`}>
                  <Link
                    href={item.kind === "entry" ? `/notebook/${item.id}` : `/ideas/${item.id}`}
                    className="flex gap-3 p-4 hover:bg-accent"
                  >
                    {item.kind === "entry" ? (
                      <NotebookPen size={18} className="mt-0.5 shrink-0 text-foreground/40" />
                    ) : (
                      <Lightbulb size={18} className="mt-0.5 shrink-0 text-foreground/40" />
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="text-xs text-foreground/60">
                        <Who p={profiles.get(item.user_id)} /> shared {item.kind === "entry" ? "an entry" : "an idea"} ·{" "}
                        {timeAgo(item.updated_at)}
                      </div>
                      <div className="font-medium">{item.title}</div>
                      {item.preview && <p className="text-sm text-foreground/60 line-clamp-2">{item.preview}</p>}
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      <aside className="flex flex-col gap-6">
        <div className="flex flex-col gap-2 rounded-lg border p-4 text-sm">
          <span className="text-xs text-foreground/50">You</span>
          <Who p={myProfile} />
          <details>
            <summary className="cursor-pointer text-xs text-foreground/60">Edit profile</summary>
            <div className="mt-3">
              <ProfileForm username={myProfile.username} displayName={myProfile.display_name} />
            </div>
          </details>
        </div>

        <div className="surface flex flex-col gap-2">
          <h2 className="font-semibold">Add a friend</h2>
          <AddFriendForm />
        </div>

        <div className="surface flex flex-col gap-2">
          <h2 className="font-semibold">Friends ({friends.length})</h2>
          {friends.length === 0 ? (
            <p className="text-sm text-foreground/50">No friends yet.</p>
          ) : (
            <ul className="flex flex-col gap-1.5 text-sm">
              {friends.map((f) => (
                <li key={other(f)} className="flex items-center gap-2">
                  <Who p={profiles.get(other(f))} />
                  <form action={removeFriendship.bind(null, other(f))} className="ml-auto">
                    <button type="submit" className="text-xs text-foreground/40 hover:text-destructive">
                      Remove
                    </button>
                  </form>
                </li>
              ))}
            </ul>
          )}
        </div>

        {outgoing.length > 0 && (
          <div className="surface flex flex-col gap-2">
            <h2 className="font-semibold">Sent requests</h2>
            <ul className="flex flex-col gap-1.5 text-sm">
              {outgoing.map((f) => (
                <li key={f.addressee} className="flex items-center gap-2">
                  <Who p={profiles.get(f.addressee)} />
                  <form action={removeFriendship.bind(null, f.addressee)} className="ml-auto">
                    <button type="submit" className="text-xs text-foreground/40 hover:text-destructive">
                      Cancel
                    </button>
                  </form>
                </li>
              ))}
            </ul>
          </div>
        )}
      </aside>
    </div>
  );
}

export default function FriendsPage() {
  return (
    <div className="flex flex-col gap-6">
      <SpecimenBanner
        seed={5}
        title="Friends"
        description="See what friends share, and manage who can see what you share."
      />
      <Suspense fallback={<p className="text-sm text-foreground/50">Loading…</p>}>
        <FriendsContent />
      </Suspense>
    </div>
  );
}
