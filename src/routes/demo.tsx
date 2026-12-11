import { useState, type ReactNode } from "react";
import { createFileRoute } from "@tanstack/react-router";
import {
  ArrowRight,
  BadgeCheck,
  CameraOff,
  Check,
  ChevronRight,
  Crown,
  Heart,
  LockKeyhole,
  MessageCircle,
  MicOff,
  Send,
  ShieldCheck,
  Sparkles,
  Star,
  Users,
  Video,
  X,
} from "lucide-react";
import { pageHead } from "@/lib/seo";

type DemoTab =
  "home" | "age" | "guest" | "text" | "video" | "friends" | "profile" | "premium" | "account";

const navigation: Array<{ id: DemoTab; label: string; number: string }> = [
  { id: "home", label: "Home", number: "01" },
  { id: "age", label: "18+ declaration", number: "02" },
  { id: "guest", label: "Guest ID", number: "03" },
  { id: "text", label: "Random Text", number: "04" },
  { id: "video", label: "Random Video", number: "05" },
  { id: "friends", label: "Friends", number: "06" },
  { id: "profile", label: "Profile", number: "07" },
  { id: "premium", label: "Premium", number: "08" },
  { id: "account", label: "Create account", number: "09" },
];

const demoPeople = [
  {
    name: "MayaSketch",
    initials: "MS",
    place: "Pune, India",
    interest: "Art · Music",
    color: "from-fuchsia-500/30 to-violet-500/20",
  },
  {
    name: "AaravCreates",
    initials: "AC",
    place: "Jaipur, India",
    interest: "Photography · Travel",
    color: "from-sky-500/30 to-cyan-500/20",
  },
  {
    name: "RiyaReads",
    initials: "RR",
    place: "Indore, India",
    interest: "Books · Films",
    color: "from-amber-500/30 to-orange-500/20",
  },
];

type DemoMessage = { from: "MayaSketch" | "You"; text: string };

export const Route = createFileRoute("/demo")({
  head: () =>
    pageHead(
      "Random Loop Offline UI Demo",
      "A disconnected, synthetic-only visual tour of the proposed Random Loop experience.",
    ),
  component: OfflineDemo,
});

function OfflineDemo() {
  const [tab, setTab] = useState<DemoTab>("home");
  const [mockAgeChecked, setMockAgeChecked] = useState(false);
  const [partnerIndex, setPartnerIndex] = useState(0);
  const [friendRequestSent, setFriendRequestSent] = useState(false);
  const [premiumOpen, setPremiumOpen] = useState(false);
  const [draft, setDraft] = useState("");
  const [messages, setMessages] = useState<DemoMessage[]>([
    { from: "MayaSketch", text: "Hey! What kind of music do you enjoy?" },
    { from: "You", text: "I like acoustic tracks and movie soundtracks." },
    { from: "MayaSketch", text: "That sounds like a great playlist." },
  ]);
  const [accountNotice, setAccountNotice] = useState(false);

  const person = demoPeople[partnerIndex % demoPeople.length]!;
  const showTab = (next: DemoTab) => {
    setTab(next);
    setAccountNotice(false);
  };
  const nextPerson = () => setPartnerIndex((current) => (current + 1) % demoPeople.length);
  const sendDemoMessage = () => {
    const text = draft.trim();
    if (!text) return;
    setMessages((current) => [...current, { from: "You", text }]);
    setDraft("");
  };

  return (
    <main className="min-h-dvh min-w-0 overflow-x-hidden bg-[#080d1b] text-slate-100">
      <div className="border-b border-violet-300/15 bg-violet-500/10 px-4 py-2.5">
        <div className="mx-auto flex max-w-7xl items-center justify-center gap-2 text-center text-[11px] font-semibold tracking-wide text-violet-100 sm:text-xs">
          <ShieldCheck className="h-4 w-4 shrink-0" />
          OFFLINE UI DEMO · FICTIONAL CONTENT · NO MEMBER SERVICES CONNECTED
        </div>
      </div>

      <header className="border-b border-white/10 bg-[#0b1224]/95 px-4 py-4 sm:px-6 lg:px-8">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => showTab("home")}
            className="flex min-w-0 items-center gap-3 text-left"
          >
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-gradient-to-br from-violet-500 to-blue-600 text-sm font-black text-white shadow-lg shadow-violet-950/40">
              RL
            </span>
            <span className="min-w-0">
              <span className="block font-display text-lg font-bold tracking-tight sm:text-xl">
                Random <span className="text-sky-400">Loop</span>
              </span>
              <span className="block text-[10px] font-medium tracking-[0.18em] text-slate-400">
                MEET NEW PEOPLE. MAKE REAL FRIENDS.
              </span>
            </span>
          </button>
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-full border border-violet-300/25 bg-violet-400/10 px-3 py-1.5 text-[11px] font-semibold text-violet-100">
              DEMO MODE
            </span>
            <span className="rounded-full border border-white/10 px-3 py-1.5 text-[11px] text-slate-400">
              No login needed
            </span>
          </div>
        </div>
      </header>

      <div className="mx-auto grid w-full max-w-7xl min-w-0 grid-cols-1 gap-5 px-3 py-5 sm:px-5 sm:py-7 lg:px-8 xl:grid-cols-[250px_minmax(0,1fr)]">
        <aside className="min-w-0 rounded-3xl border border-white/10 bg-[#101a30] p-3 sm:p-4">
          <div className="flex items-center justify-between px-2 pb-3">
            <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-slate-400">
              Experience tour
            </p>
            <span className="text-[10px] text-slate-500">9 screens</span>
          </div>
          <nav
            aria-label="Demo screens"
            className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-1"
          >
            {navigation.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => showTab(item.id)}
                aria-current={tab === item.id ? "page" : undefined}
                className={
                  tab === item.id
                    ? "flex min-h-11 min-w-0 items-center gap-2 rounded-xl border border-violet-300/30 bg-violet-500/15 px-3 py-2.5 text-left text-xs font-semibold text-white shadow-inner sm:text-sm"
                    : "flex min-h-11 min-w-0 items-center gap-2 rounded-xl border border-white/5 px-3 py-2.5 text-left text-xs text-slate-400 transition hover:border-white/15 hover:bg-white/5 hover:text-white sm:text-sm"
                }
              >
                <span
                  className={
                    tab === item.id
                      ? "font-mono text-[10px] text-violet-300"
                      : "font-mono text-[10px] text-slate-600"
                  }
                >
                  {item.number}
                </span>
                <span className="min-w-0 break-words">{item.label}</span>
                {tab === item.id && <ChevronRight className="ml-auto h-3.5 w-3.5 shrink-0" />}
              </button>
            ))}
          </nav>
          <div className="mt-4 hidden rounded-2xl border border-emerald-300/15 bg-emerald-400/5 p-3 xl:block">
            <div className="flex items-center gap-2 text-xs font-semibold text-emerald-200">
              <LockKeyhole className="h-4 w-4" /> Isolated by design
            </div>
            <p className="mt-2 text-[11px] leading-5 text-slate-400">
              All demo interactions stay in temporary page state. No accounts, messages, or requests
              are saved.
            </p>
          </div>
        </aside>

        <section className="min-w-0 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-[10px] font-bold uppercase tracking-[0.22em] text-violet-300">
                Random Loop · Product walkthrough
              </p>
              <p className="mt-1 text-xs text-slate-400">
                Every screen and profile below is synthetic demonstration content.
              </p>
            </div>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-300/20 bg-emerald-400/5 px-3 py-1.5 text-[10px] font-semibold text-emerald-200">
              <Check className="h-3 w-3" /> Live services disconnected
            </span>
          </div>

          {tab === "home" && (
            <div className="space-y-5">
              <section className="relative isolate overflow-hidden rounded-[2rem] border border-violet-200/15 bg-gradient-to-br from-[#24194a] via-[#15264b] to-[#0f1b31] p-5 sm:p-8 lg:p-10">
                <div className="pointer-events-none absolute -right-16 -top-24 -z-10 h-72 w-72 rounded-full bg-violet-500/20 blur-3xl" />
                <div className="pointer-events-none absolute -bottom-24 left-1/3 -z-10 h-64 w-64 rounded-full bg-sky-400/10 blur-3xl" />
                <span className="inline-flex items-center gap-2 rounded-full border border-violet-200/20 bg-violet-200/10 px-3 py-1.5 text-[10px] font-semibold text-violet-100">
                  <Sparkles className="h-3.5 w-3.5" /> A fresh way to connect
                </span>
                <h1 className="mt-5 max-w-3xl font-display text-3xl font-bold leading-tight tracking-tight sm:text-4xl lg:text-5xl">
                  Meet new people.
                  <br />
                  <span className="bg-gradient-to-r from-sky-300 to-violet-300 bg-clip-text text-transparent">
                    Make real friends.
                  </span>
                </h1>
                <p className="mt-4 max-w-2xl text-sm leading-7 text-slate-300 sm:text-base">
                  A friendly place to discover new conversations, share interests and build
                  meaningful friendships.
                </p>
                <div className="mt-7 flex flex-wrap gap-3">
                  <button
                    type="button"
                    onClick={() => showTab("age")}
                    className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-violet-500 px-5 py-3 text-sm font-bold text-white shadow-lg shadow-violet-950/40 transition hover:bg-violet-400"
                  >
                    Start Chatting <ArrowRight className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => showTab("friends")}
                    className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl border border-white/15 bg-white/5 px-5 py-3 text-sm font-semibold text-white hover:bg-white/10"
                  >
                    <Users className="h-4 w-4" /> Explore Friends
                  </button>
                </div>
                <p className="mt-4 text-[10px] text-violet-100/70">
                  Demo navigation only · no real chat will start
                </p>
              </section>

              <div className="grid min-w-0 gap-3 sm:grid-cols-3">
                {[
                  {
                    icon: MessageCircle,
                    title: "Random Text",
                    desc: "A clean, lightweight conversation layout.",
                    target: "text" as DemoTab,
                  },
                  {
                    icon: Video,
                    title: "Random Video",
                    desc: "A visual preview of the video-chat screen.",
                    target: "video" as DemoTab,
                  },
                  {
                    icon: Heart,
                    title: "Friends",
                    desc: "See profiles and friend-request states.",
                    target: "friends" as DemoTab,
                  },
                ].map((item) => (
                  <button
                    key={item.title}
                    type="button"
                    onClick={() => showTab(item.target)}
                    className="min-w-0 rounded-2xl border border-white/10 bg-[#101a30] p-4 text-left transition hover:-translate-y-0.5 hover:border-violet-300/30"
                  >
                    <item.icon className="h-5 w-5 text-sky-300" />
                    <h2 className="mt-3 text-sm font-bold">{item.title}</h2>
                    <p className="mt-1 text-xs leading-5 text-slate-400">{item.desc}</p>
                  </button>
                ))}
              </div>
            </div>
          )}

          {tab === "age" && (
            <Panel
              eyebrow="Step 02 · Onboarding mock-up"
              title="A safer start begins with clarity"
              description="This screen illustrates where an 18+ declaration may appear in the proposed product. It does not ask for, record or verify your age."
            >
              <div className="mx-auto max-w-xl rounded-2xl border border-white/10 bg-[#0b1427] p-5 sm:p-7">
                <div className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-violet-400/10 text-violet-200">
                  <ShieldCheck className="h-7 w-7" />
                </div>
                <h2 className="mt-4 text-center font-display text-xl font-bold">
                  Before you continue
                </h2>
                <p className="mt-2 text-center text-sm leading-6 text-slate-400">
                  The proposed service is intended for adults. Age declaration and independent age
                  assurance are separate steps.
                </p>
                <button
                  type="button"
                  onClick={() => setMockAgeChecked((value) => !value)}
                  className="mt-5 flex w-full items-start gap-3 rounded-xl border border-white/10 bg-white/[0.03] p-4 text-left"
                >
                  <span
                    className={
                      mockAgeChecked
                        ? "mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded border border-violet-300 bg-violet-500"
                        : "mt-0.5 h-5 w-5 shrink-0 rounded border border-slate-500"
                    }
                  >
                    {mockAgeChecked && <Check className="h-3.5 w-3.5" />}
                  </span>
                  <span className="text-sm leading-6">
                    I understand this is a visual mock-up of an 18+ declaration screen.
                  </span>
                </button>
                <p className="mt-3 text-[11px] leading-5 text-amber-200/80">
                  Selecting this demo control is not an age declaration, verification, or permission
                  to use member features.
                </p>
                <button
                  type="button"
                  disabled={!mockAgeChecked}
                  onClick={() => showTab("guest")}
                  className="mt-5 min-h-12 w-full rounded-xl bg-violet-500 px-4 py-3 text-sm font-bold text-white disabled:cursor-not-allowed disabled:opacity-40"
                >
                  Continue to Guest ID · demo only
                </button>
              </div>
            </Panel>
          )}

          {tab === "guest" && (
            <Panel
              eyebrow="Step 03 · Guest onboarding"
              title="Your conversation starts with a Guest ID"
              description="A proposed anonymous-first welcome screen, populated with a fictional ID for layout review."
            >
              <div className="mx-auto max-w-xl rounded-2xl border border-violet-200/15 bg-gradient-to-br from-violet-500/10 to-sky-500/5 p-5 text-center sm:p-8">
                <div className="mx-auto grid h-16 w-16 place-items-center rounded-2xl bg-violet-400/15 font-display text-2xl font-bold text-violet-100">
                  RL
                </div>
                <p className="mt-5 text-xs text-slate-400">YOUR DEMONSTRATION ID</p>
                <p className="mt-2 font-mono text-2xl font-bold tracking-wide sm:text-3xl">
                  Guest #RL-DEMO-2048
                </p>
                <span className="mt-3 inline-flex rounded-full border border-emerald-300/20 bg-emerald-400/5 px-3 py-1 text-[10px] font-semibold text-emerald-200">
                  Fictional sample identity
                </span>
                <p className="mx-auto mt-4 max-w-sm text-xs leading-6 text-slate-400">
                  No user account, cookie session, database row or permanent identity was created.
                </p>
                <button
                  type="button"
                  onClick={() => showTab("text")}
                  className="mt-6 inline-flex min-h-12 items-center gap-2 rounded-xl bg-violet-500 px-5 py-3 text-sm font-bold text-white"
                >
                  View Text Chat screen <ArrowRight className="h-4 w-4" />
                </button>
              </div>
            </Panel>
          )}

          {tab === "text" && (
            <Panel
              eyebrow="Step 04 · Conversation layout"
              title="Random Text Chat"
              description="A responsive chat mock-up with locally defined sample messages. The demo composer only updates this screen's temporary state."
            >
              <div className="overflow-hidden rounded-2xl border border-white/10 bg-[#0a1326]">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 px-4 py-3">
                  <div className="flex min-w-0 items-center gap-3">
                    <Avatar initials={person.initials} color={person.color} />
                    <div className="min-w-0">
                      <p className="truncate text-sm font-bold">{person.name}</p>
                      <p className="text-[10px] text-emerald-300">
                        Sample conversation · not connected
                      </p>
                    </div>
                  </div>
                  <span className="rounded-full border border-violet-300/20 px-3 py-1 text-[10px] text-violet-200">
                    DEMO CHAT
                  </span>
                </div>
                <div className="min-h-64 space-y-3 p-4 sm:p-5">
                  {messages.map((message, index) => (
                    <div
                      key={index}
                      className={
                        message.from === "You"
                          ? "ml-auto max-w-[88%] rounded-2xl rounded-br-sm bg-violet-500/20 px-4 py-3 text-sm leading-6"
                          : "max-w-[88%] rounded-2xl rounded-bl-sm border border-white/10 bg-white/5 px-4 py-3 text-sm leading-6"
                      }
                    >
                      <p className="break-words">{message.text}</p>
                      <p className="mt-1 text-[9px] text-slate-500">
                        {message.from} · sample message
                      </p>
                    </div>
                  ))}
                </div>
                <div className="flex min-w-0 flex-wrap gap-2 border-t border-white/10 bg-white/[0.02] p-3">
                  <input
                    value={draft}
                    onChange={(event) => setDraft(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === "Enter") sendDemoMessage();
                    }}
                    aria-label="Demo message composer"
                    placeholder="Type a sample message…"
                    className="min-h-11 min-w-0 flex-1 rounded-xl border border-white/10 bg-[#101a30] px-3 text-sm outline-none placeholder:text-slate-600 focus:border-violet-400/50"
                  />
                  <button
                    type="button"
                    onClick={sendDemoMessage}
                    className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-violet-500 px-4 text-xs font-bold"
                  >
                    <Send className="h-4 w-4" /> Send
                  </button>
                </div>
              </div>
              <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                <p className="text-[11px] text-slate-400">
                  Send and Next only change the local demo preview.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    nextPerson();
                    setMessages([
                      { from: "MayaSketch", text: "Hello from the next sample screen!" },
                    ]);
                  }}
                  className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-white/15 px-4 text-xs font-semibold hover:bg-white/5"
                >
                  Skip / Next <ArrowRight className="h-4 w-4" />
                </button>
              </div>
            </Panel>
          )}

          {tab === "video" && (
            <Panel
              eyebrow="Step 05 · Video layout mock-up"
              title="Random Video Chat"
              description="Static illustration tiles only. The page does not request camera or microphone permission and never creates a media connection."
            >
              <div className="grid min-w-0 gap-3 sm:grid-cols-2">
                <div className="relative grid aspect-video min-w-0 place-items-center overflow-hidden rounded-2xl border border-violet-200/15 bg-gradient-to-br from-[#30225a] via-[#172f55] to-[#0c172b]">
                  <div className="text-center">
                    <Avatar initials="YOU" color="from-violet-400/30 to-indigo-500/20" large />
                    <p className="mt-3 text-sm font-semibold">Your preview tile</p>
                    <p className="mt-1 text-[10px] text-slate-400">Static artwork · no camera</p>
                  </div>
                  <span className="absolute bottom-3 left-3 rounded-full bg-black/40 px-2.5 py-1 text-[9px] text-slate-200">
                    CAMERA DISABLED
                  </span>
                </div>
                <div className="relative grid aspect-video min-w-0 place-items-center overflow-hidden rounded-2xl border border-sky-200/15 bg-gradient-to-br from-[#163e55] via-[#19304e] to-[#111a31]">
                  <div className="text-center">
                    <Avatar initials={person.initials} color={person.color} large />
                    <p className="mt-3 text-sm font-semibold">{person.name}</p>
                    <p className="mt-1 text-[10px] text-slate-400">Synthetic profile · no stream</p>
                  </div>
                  <span className="absolute bottom-3 left-3 rounded-full bg-black/40 px-2.5 py-1 text-[9px] text-slate-200">
                    DEMO PARTNER
                  </span>
                </div>
              </div>
              <div className="mt-4 flex flex-wrap gap-2">
                <span className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-white/10 px-3 text-xs text-slate-400">
                  <CameraOff className="h-4 w-4" /> Camera off
                </span>
                <span className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-white/10 px-3 text-xs text-slate-400">
                  <MicOff className="h-4 w-4" /> Microphone off
                </span>
                <button
                  type="button"
                  onClick={nextPerson}
                  className="ml-auto inline-flex min-h-10 items-center gap-2 rounded-xl bg-violet-500 px-4 text-xs font-bold"
                >
                  Skip / Next <ArrowRight className="h-4 w-4" />
                </button>
              </div>
            </Panel>
          )}

          {tab === "friends" && (
            <Panel
              eyebrow="Step 06 · Social experience"
              title="Your Friends space"
              description="Sample friend cards and request states. The request control updates a label locally and does not send a request."
            >
              <div className="grid min-w-0 gap-3 md:grid-cols-2">
                {demoPeople.map((sample, index) => (
                  <article
                    key={sample.name}
                    className="flex min-w-0 items-center gap-3 rounded-2xl border border-white/10 bg-[#0b1427] p-4"
                  >
                    <Avatar initials={sample.initials} color={sample.color} />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-bold">{sample.name}</p>
                      <p className="mt-1 truncate text-[10px] text-slate-400">{sample.interest}</p>
                      <p className="mt-1 text-[10px] text-slate-500">
                        {sample.place} · Demo profile
                      </p>
                    </div>
                    {index === 0 ? (
                      <span className="rounded-full bg-emerald-400/10 px-2 py-1 text-[9px] text-emerald-200">
                        Friend
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setFriendRequestSent((value) => !value)}
                        className="min-h-9 shrink-0 rounded-lg border border-violet-300/25 px-3 text-[10px] font-semibold text-violet-100 hover:bg-violet-400/10"
                      >
                        {friendRequestSent && index === 1 ? "Sent · demo" : "Add friend"}
                      </button>
                    )}
                  </article>
                ))}
              </div>
              <div className="mt-4 rounded-2xl border border-amber-200/15 bg-amber-400/5 p-4">
                <p className="text-xs font-semibold text-amber-100">Friend Request demonstration</p>
                <p className="mt-1 text-[11px] leading-5 text-slate-400">
                  The sample button changes its local label only. Nothing is sent or stored.
                </p>
                {friendRequestSent && (
                  <p className="mt-2 text-xs text-emerald-200">
                    Demo state: request marked as sent on this screen.
                  </p>
                )}
              </div>
            </Panel>
          )}

          {tab === "profile" && (
            <Panel
              eyebrow="Step 07 · Profile screen"
              title="A profile that feels like you"
              description="Illustrative profile layout with fictional content and editable-looking controls that are intentionally non-persistent."
            >
              <div className="overflow-hidden rounded-2xl border border-white/10 bg-[#0b1427]">
                <div className="h-28 bg-gradient-to-r from-violet-600/60 via-blue-500/40 to-cyan-400/30 sm:h-36" />
                <div className="px-4 pb-5 sm:px-6">
                  <div className="-mt-10 flex flex-wrap items-end justify-between gap-3">
                    <Avatar initials="AC" color="from-sky-400/40 to-indigo-500/30" large />
                    <span className="rounded-full border border-violet-300/20 bg-violet-400/10 px-3 py-1 text-[10px] font-semibold text-violet-100">
                      SYNTHETIC PROFILE
                    </span>
                  </div>
                  <h2 className="mt-3 text-xl font-bold">
                    AaravCreates <BadgeCheck className="inline h-4 w-4 text-sky-300" />
                  </h2>
                  <p className="mt-1 text-xs text-slate-400">Jaipur, India · sample profile</p>
                  <p className="mt-4 max-w-2xl text-sm leading-6 text-slate-300">
                    Curious creator who enjoys photography, discovering new places and sharing ideas
                    with kind people.
                  </p>
                  <div className="mt-4 flex flex-wrap gap-2">
                    <Tag>Photography</Tag>
                    <Tag>Travel</Tag>
                    <Tag>Design</Tag>
                    <Tag>Technology</Tag>
                  </div>
                  <div className="mt-5 grid gap-3 sm:grid-cols-2">
                    <div className="rounded-xl border border-white/10 p-3">
                      <p className="text-[10px] text-slate-500">About</p>
                      <p className="mt-1 text-xs text-slate-300">
                        A few lines about interests and hobbies.
                      </p>
                    </div>
                    <div className="rounded-xl border border-white/10 p-3">
                      <p className="text-[10px] text-slate-500">Profile settings</p>
                      <p className="mt-1 text-xs text-slate-300">
                        Photo, bio and social link placeholders.
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            </Panel>
          )}

          {tab === "premium" && (
            <Panel
              eyebrow="Step 08 · Premium design"
              title="More ways to make your experience yours"
              description="A promotional screen and popup concept. Pricing and benefits are sample UI content, not an offer or payment flow."
            >
              <div className="relative overflow-hidden rounded-2xl border border-amber-200/20 bg-gradient-to-br from-[#3e2c12] via-[#231d27] to-[#111827] p-5 sm:p-8">
                <div className="pointer-events-none absolute -right-10 -top-12 h-48 w-48 rounded-full bg-amber-400/15 blur-3xl" />
                <div className="relative flex flex-wrap items-center justify-between gap-3">
                  <span className="inline-flex items-center gap-2 rounded-full bg-amber-300/10 px-3 py-1.5 text-[10px] font-bold text-amber-200">
                    <Crown className="h-4 w-4" /> RANDOM LOOP PREMIUM
                  </span>
                  <span className="text-[10px] text-amber-100/60">DEMO PRICE</span>
                </div>
                <h2 className="relative mt-5 font-display text-3xl font-bold">
                  A little more of everything.
                </h2>
                <p className="relative mt-2 max-w-lg text-sm leading-6 text-slate-300">
                  An example premium upsell with a clear feature summary and a focused
                  call-to-action.
                </p>
                <div className="relative mt-5 flex flex-wrap items-end gap-2">
                  <span className="text-4xl font-black">₹99</span>
                  <span className="pb-1 text-xs text-slate-400">/ month · illustrative only</span>
                </div>
                <button
                  type="button"
                  onClick={() => setPremiumOpen(true)}
                  className="relative mt-6 inline-flex min-h-12 items-center gap-2 rounded-xl bg-amber-300 px-5 py-3 text-sm font-black text-amber-950 hover:bg-amber-200"
                >
                  Preview Premium popup <Sparkles className="h-4 w-4" />
                </button>
              </div>
              <div className="mt-4 grid gap-3 sm:grid-cols-3">
                {[
                  "Extra profile highlights",
                  "More personalisation",
                  "Premium membership badge",
                ].map((label) => (
                  <div
                    key={label}
                    className="rounded-xl border border-white/10 bg-[#0b1427] p-3 text-xs text-slate-300"
                  >
                    <Star className="mb-2 h-4 w-4 text-amber-300" />
                    {label}
                    <p className="mt-1 text-[10px] text-slate-500">Example benefit only</p>
                  </div>
                ))}
              </div>
            </Panel>
          )}

          {tab === "account" && (
            <Panel
              eyebrow="Step 09 · Optional account conversion"
              title="Keep your profile with a permanent account"
              description="This shows the proposed Guest-to-account conversion screen. Inputs are illustrative and the button never submits or stores information."
            >
              <div className="mx-auto max-w-xl rounded-2xl border border-white/10 bg-[#0b1427] p-5 sm:p-7">
                <div className="flex items-center gap-3">
                  <div className="grid h-11 w-11 place-items-center rounded-xl bg-sky-400/10 text-sky-200">
                    <Users className="h-5 w-5" />
                  </div>
                  <div>
                    <p className="text-sm font-bold">Create your account</p>
                    <p className="text-[10px] text-slate-400">Optional · demo screen</p>
                  </div>
                </div>
                <div className="mt-5 grid gap-3 sm:grid-cols-2">
                  <label className="text-xs text-slate-300">
                    Email address
                    <input
                      disabled
                      placeholder="demo@example.test"
                      className="mt-2 min-h-11 w-full min-w-0 rounded-xl border border-white/10 bg-white/5 px-3 text-sm opacity-70"
                    />
                  </label>
                  <label className="text-xs text-slate-300">
                    Username
                    <input
                      disabled
                      placeholder="Choose a username"
                      className="mt-2 min-h-11 w-full min-w-0 rounded-xl border border-white/10 bg-white/5 px-3 text-sm opacity-70"
                    />
                  </label>
                  <label className="text-xs text-slate-300 sm:col-span-2">
                    Password
                    <input
                      disabled
                      type="password"
                      placeholder="••••••••••"
                      className="mt-2 min-h-11 w-full min-w-0 rounded-xl border border-white/10 bg-white/5 px-3 text-sm opacity-70"
                    />
                  </label>
                </div>
                <button
                  type="button"
                  onClick={() => setAccountNotice(true)}
                  className="mt-5 min-h-12 w-full rounded-xl bg-violet-500 px-4 py-3 text-sm font-bold text-white"
                >
                  Preview account creation state
                </button>
                {accountNotice && (
                  <p className="mt-3 rounded-xl border border-emerald-300/20 bg-emerald-400/5 p-3 text-xs text-emerald-200">
                    Demo only: no account was created and no information was submitted.
                  </p>
                )}
                <p className="mt-4 text-center text-[10px] leading-5 text-slate-500">
                  Please do not enter real passwords or personal information in this mock-up.
                </p>
              </div>
            </Panel>
          )}
        </section>
      </div>

      <footer className="border-t border-white/10 px-4 py-5 text-center text-[10px] leading-5 text-slate-500 sm:px-6">
        Random Loop Offline UI Demo · fictional users and sample content · no login, database,
        member APIs, realtime, payments or media access.
      </footer>

      {premiumOpen && (
        <div
          role="presentation"
          onClick={() => setPremiumOpen(false)}
          className="fixed inset-0 z-50 grid place-items-center overflow-y-auto bg-black/75 p-4 backdrop-blur-sm"
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="demo-premium-title"
            onClick={(event) => event.stopPropagation()}
            className="relative my-auto w-full max-w-md rounded-3xl border border-amber-200/20 bg-[#161b2b] p-6 shadow-2xl shadow-black/60 sm:p-8"
          >
            <button
              type="button"
              aria-label="Close Premium demo popup"
              onClick={() => setPremiumOpen(false)}
              className="absolute right-4 top-4 grid h-9 w-9 place-items-center rounded-full border border-white/10 text-slate-400 hover:bg-white/10"
            >
              <X className="h-4 w-4" />
            </button>
            <div className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-amber-300/10 text-amber-200">
              <Crown className="h-7 w-7" />
            </div>
            <p className="mt-4 text-center text-[10px] font-bold tracking-[0.2em] text-amber-200">
              PREMIUM · DEMO POPUP
            </p>
            <h2
              id="demo-premium-title"
              className="mt-2 text-center font-display text-2xl font-bold"
            >
              Unlock your next level
            </h2>
            <p className="mt-2 text-center text-xs leading-6 text-slate-400">
              A sample promotional popup. No payment, wallet, UPI or subscription service is
              connected.
            </p>
            <div className="my-5 rounded-2xl border border-amber-200/15 bg-amber-300/5 p-4 text-center">
              <p className="text-3xl font-black text-amber-100">
                ₹99 <span className="text-xs font-medium text-slate-400">/ month · sample</span>
              </p>
              <p className="mt-1 text-[10px] text-slate-500">Illustrative price only</p>
            </div>
            <button
              type="button"
              onClick={() => setPremiumOpen(false)}
              className="min-h-12 w-full rounded-xl bg-amber-300 px-4 py-3 text-sm font-black text-amber-950"
            >
              Close demo popup
            </button>
          </section>
        </div>
      )}
    </main>
  );
}

function Panel({
  eyebrow,
  title,
  description,
  children,
}: {
  eyebrow: string;
  title: string;
  description: string;
  children: ReactNode;
}) {
  return (
    <article className="min-w-0 rounded-3xl border border-white/10 bg-[#101a30] p-4 sm:p-6 lg:p-8">
      <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-violet-300">{eyebrow}</p>
      <h1 className="mt-2 font-display text-2xl font-bold tracking-tight sm:text-3xl">{title}</h1>
      <p className="mt-2 max-w-2xl text-xs leading-6 text-slate-400 sm:text-sm">{description}</p>
      <div className="mt-6 min-w-0">{children}</div>
    </article>
  );
}

function Avatar({
  initials,
  color,
  large = false,
}: {
  initials: string;
  color: string;
  large?: boolean;
}) {
  return (
    <span
      className={
        large
          ? `grid h-20 w-20 shrink-0 place-items-center rounded-3xl bg-gradient-to-br ${color} text-xl font-black text-white ring-4 ring-[#101a30] sm:h-24 sm:w-24`
          : `grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-gradient-to-br ${color} text-sm font-black text-white`
      }
    >
      {initials}
    </span>
  );
}

function Tag({ children }: { children: ReactNode }) {
  return (
    <span className="rounded-full border border-sky-200/15 bg-sky-300/5 px-3 py-1.5 text-[10px] font-medium text-sky-100">
      {children}
    </span>
  );
}
