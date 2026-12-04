import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { Flag, Loader2, Send, Shuffle, SkipForward, UserPlus, Ban, X } from "lucide-react";
import { AppShell, PrototypeNote } from "@/components/gl/AppShell";
import { INTERESTS } from "@/lib/demo-data";
import { pageHead } from "@/lib/seo";

export const Route = createFileRoute("/chat")({
  head: () => pageHead("Random chat", "Get matched with someone new who shares your interests."),
  component: Chat,
});

type Status = "idle" | "searching" | "connected" | "ended";
type Msg = { id: number; from: "me" | "system"; text: string };

function Chat() {
  const [status, setStatus] = useState<Status>("idle");
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [text, setText] = useState("");
  const idRef = useRef(0);
  const endRef = useRef<HTMLDivElement>(null);
  const mine = INTERESTS.slice(0, 4);

  useEffect(() => {
    if (status !== "searching") return;
    const t = setTimeout(() => {
      setStatus("connected");
      setMsgs([
        {
          id: ++idRef.current,
          from: "system",
          text: "Connected to a demo stranger. You both like Music.",
        },
      ]);
    }, 1800);
    return () => clearTimeout(t);
  }, [status]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "end" });
  }, [msgs]);

  const start = () => {
    setMsgs([]);
    setStatus("searching");
  };
  const disconnect = () => {
    setStatus("ended");
    setMsgs((m) => [...m, { id: ++idRef.current, from: "system", text: "You disconnected." }]);
  };
  const send = () => {
    const t = text.trim();
    if (!t || status !== "connected") return;
    setMsgs((m) => [...m, { id: ++idRef.current, from: "me", text: t }]);
    setText("");
  };

  const statusLabel = {
    idle: "Not connected",
    searching: "Looking for someone…",
    connected: "Connected",
    ended: "Chat ended",
  }[status];
  const dot = {
    idle: "bg-muted-foreground",
    searching: "bg-chart-4 animate-pulse",
    connected: "bg-success",
    ended: "bg-destructive",
  }[status];

  return (
    <AppShell
      title="Random chat"
      actions={
        <span className="flex items-center gap-2 text-sm text-muted-foreground">
          <span className={`h-2 w-2 rounded-full ${dot}`} />
          {statusLabel}
        </span>
      }
    >
      <div className="mx-auto flex h-[calc(100vh-11rem)] max-w-3xl flex-col rounded-2xl border border-border bg-card md:h-[calc(100vh-8rem)]">
        <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 border-b border-border px-4 py-3">
          <div className="flex min-w-0 flex-wrap gap-1.5">
            {mine.map((i) => (
              <span key={i} className="rounded-full bg-accent px-2.5 py-0.5 text-xs">
                {i}
              </span>
            ))}
          </div>
          {status === "connected" && (
            <div className="flex gap-1">
              <IconBtn label="Add friend" icon={UserPlus} />
              <IconBtn label="Block" icon={Ban} onClick={disconnect} />
              <IconBtn label="Report" icon={Flag} onClick={disconnect} />
            </div>
          )}
        </div>

        <div className="flex-1 overflow-y-auto p-4">
          {status === "idle" && (
            <div className="grid h-full place-items-center text-center">
              <div>
                <div className="mx-auto mb-5 grid h-20 w-20 place-items-center rounded-full bg-gradient-brand shadow-glow">
                  <Shuffle className="h-8 w-8 text-primary-foreground" />
                </div>
                <h2 className="font-display text-2xl font-semibold">Meet someone new</h2>
                <p className="mt-1 text-sm text-muted-foreground">
                  You'll only be matched with people in your age group.
                </p>
                <button
                  onClick={start}
                  className="mt-6 rounded-full bg-gradient-brand px-8 py-3 font-semibold text-primary-foreground shadow-glow"
                >
                  Start
                </button>
              </div>
            </div>
          )}
          {status === "searching" && (
            <div className="grid h-full place-items-center text-center text-muted-foreground">
              <div>
                <Loader2 className="mx-auto mb-3 h-8 w-8 animate-spin text-primary" />
                Finding someone who likes {mine.join(", ")}…
              </div>
            </div>
          )}
          {(status === "connected" || status === "ended") && (
            <div className="space-y-2">
              {msgs.map((m) =>
                m.from === "system" ? (
                  <p key={m.id} className="py-2 text-center text-xs text-muted-foreground">
                    {m.text}
                  </p>
                ) : (
                  <div key={m.id} className="flex justify-end">
                    <p className="max-w-[75%] rounded-2xl rounded-br-md bg-gradient-brand px-4 py-2 text-sm text-primary-foreground">
                      {m.text}
                    </p>
                  </div>
                ),
              )}
              <div ref={endRef} />
            </div>
          )}
        </div>

        <div className="space-y-3 border-t border-border p-3">
          {status === "connected" && (
            <PrototypeNote>
              Live matching isn't connected yet, so the stranger won't reply.
            </PrototypeNote>
          )}
          <div className="flex gap-2">
            {status === "connected" ? (
              <button
                onClick={disconnect}
                className="flex items-center gap-1.5 rounded-xl border border-border px-3 text-sm hover:bg-destructive/20"
              >
                <X className="h-4 w-4" />
                <span className="hidden sm:inline">Disconnect</span>
              </button>
            ) : null}
            {(status === "connected" || status === "ended") && (
              <button
                onClick={start}
                className="flex items-center gap-1.5 rounded-xl border border-border px-3 text-sm hover:bg-accent"
              >
                <SkipForward className="h-4 w-4" />
                <span className="hidden sm:inline">Next</span>
              </button>
            )}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                send();
              }}
              className="flex flex-1 gap-2"
            >
              <input
                value={text}
                onChange={(e) => setText(e.target.value)}
                disabled={status !== "connected"}
                maxLength={500}
                placeholder={
                  status === "connected" ? "Type a message…" : "Connect to start chatting"
                }
                className="min-w-0 flex-1 rounded-xl border border-input bg-background px-4 py-2.5 text-sm outline-hidden focus:border-primary disabled:opacity-50"
              />
              <button
                disabled={status !== "connected" || !text.trim()}
                aria-label="Send"
                className="grid w-11 place-items-center rounded-xl bg-gradient-brand text-primary-foreground disabled:opacity-40"
              >
                <Send className="h-4 w-4" />
              </button>
            </form>
          </div>
        </div>
      </div>
    </AppShell>
  );
}

function IconBtn({
  label,
  icon: Icon,
  onClick,
}: {
  label: string;
  icon: typeof Send;
  onClick?: () => void;
}) {
  return (
    <button
      onClick={onClick}
      aria-label={label}
      title={label}
      className="rounded-lg p-2 text-muted-foreground hover:bg-accent hover:text-foreground"
    >
      <Icon className="h-4 w-4" />
    </button>
  );
}
