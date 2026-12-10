import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import QRCode from "qrcode";
import {
  CheckCircle2,
  Clock,
  Download,
  FileText,
  Megaphone,
  QrCode,
  ShieldCheck,
  Smartphone,
} from "lucide-react";
import { AppShell, Panel } from "@/components/gl/AppShell";
import { useAuth } from "@/context/AuthContext";
import { apiRequest } from "@/lib/api-client";
import { pageHead } from "@/lib/seo";
import type { AppDownloadSettings } from "@/lib/types";

export const Route = createFileRoute("/download")({
  head: () =>
    pageHead(
      "Download Random Loop App",
      "Get the official Random Loop Android APK download, version notes, and QR install link.",
    ),
  component: DownloadPage,
});

function DownloadPage() {
  const { websiteConfig } = useAuth();
  const [settings, setSettings] = useState<AppDownloadSettings | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    void apiRequest<{ settings: AppDownloadSettings }>("/api/download")
      .then((res) => {
        if (active) setSettings(res.settings);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const androidEnabled = websiteConfig.downloadMaintenance.androidAppEnabled !== false;
  const isLive = Boolean(
    androidEnabled &&
    settings?.isPublished &&
    settings.downloadUrl &&
    settings.downloadUrl.startsWith("https://"),
  );

  useEffect(() => {
    if (!isLive || !settings?.downloadUrl) {
      setQrDataUrl(null);
      return;
    }
    let active = true;
    void QRCode.toDataURL(settings.downloadUrl, { width: 220, margin: 2 })
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {
        if (active) setQrDataUrl(null);
      });
    return () => {
      active = false;
    };
  }, [isLive, settings?.downloadUrl]);

  return (
    <AppShell title="Download Random Loop" requireAgeGate={false}>
      <div className="mx-auto max-w-4xl space-y-6">
        {settings?.announcement && (
          <div className="flex items-center gap-3 rounded-2xl border border-primary/40 bg-primary/10 px-4 py-3 text-sm">
            <Megaphone className="h-4 w-4 shrink-0 text-primary" />
            <span>{settings.announcement}</span>
          </div>
        )}

        <Panel className="bg-gradient-to-br from-primary/15 via-card to-card">
          <div className="grid gap-6 md:grid-cols-[1.4fr_1fr] md:items-center">
            <div className="space-y-3">
              <div className="inline-flex items-center gap-2 rounded-full border border-primary/40 bg-primary/15 px-3 py-1 text-xs font-semibold text-primary">
                <Smartphone className="h-3.5 w-3.5" />
                Android App{settings?.version?.trim() ? " · v" + settings.version : ""}
              </div>
              <h2 className="font-display text-3xl font-bold">Random Loop for Android</h2>
              <p className="text-sm text-muted-foreground">
                Access real-time video chat, safe communities, wallet top-ups, and friend calls from
                your Android device.
              </p>

              {loading ? (
                <p className="text-xs text-muted-foreground">Checking release availability…</p>
              ) : !androidEnabled ? (
                <div className="mt-2 inline-flex items-center gap-2 rounded-xl border border-amber-500/40 bg-amber-500/15 px-4 py-2.5 text-sm font-semibold text-amber-500">
                  <Clock className="h-4 w-4" /> Android app downloads are currently unavailable.
                </div>
              ) : isLive && settings?.downloadUrl ? (
                <div className="pt-2">
                  <a
                    href={settings.downloadUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-2 rounded-xl bg-gradient-brand px-6 py-3 text-sm font-semibold text-primary-foreground shadow-glow transition-transform hover:scale-[1.01]"
                  >
                    <Download className="h-4 w-4" />
                    Download Android App
                    {settings.version.trim() ? " (v" + settings.version + ")" : ""}
                  </a>
                  <p className="mt-2 inline-flex items-center gap-1.5 text-xs text-emerald-500">
                    <CheckCircle2 className="h-3.5 w-3.5" /> Official HTTPS download link
                  </p>
                </div>
              ) : (
                <div className="mt-2 inline-flex items-center gap-2 rounded-xl border border-amber-500/40 bg-amber-500/15 px-4 py-2.5 text-sm font-semibold text-amber-500">
                  <Clock className="h-4 w-4" /> Coming Soon — Official APK link will appear here
                  when the official release is available.
                </div>
              )}
            </div>

            <div className="flex flex-col items-center justify-center rounded-2xl border border-border bg-background/70 p-5 text-center">
              {qrDataUrl ? (
                <>
                  <img
                    src={qrDataUrl}
                    alt="QR code to download Random Loop Android App"
                    className="h-44 w-44 rounded-xl bg-white p-2"
                  />
                  <p className="mt-2 text-xs text-muted-foreground">
                    Scan with your Android camera to open the official download.
                  </p>
                </>
              ) : (
                <>
                  <QrCode className="mb-2 h-14 w-14 text-muted-foreground/60" />
                  <p className="text-xs font-medium text-foreground">QR Code Pending Release</p>
                  <p className="mt-1 text-[11px] text-muted-foreground">
                    Scannable QR will appear automatically when the Admin publishes the APK link.
                  </p>
                </>
              )}
            </div>
          </div>
        </Panel>

        <div className="grid gap-6 md:grid-cols-2">
          <Panel title="Release Notes">
            <div className="flex items-start gap-2.5 text-sm text-muted-foreground">
              <FileText className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
              <p className="whitespace-pre-line">
                {settings?.releaseNotes || "Release notes will be published with the official APK."}
              </p>
            </div>
          </Panel>

          <Panel title="Installation Instructions">
            <div className="flex items-start gap-2.5 text-sm text-muted-foreground">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
              <p className="whitespace-pre-line">
                {settings?.installInstructions ||
                  "The official Android download will be available here after a release APK has been built, signed, and hosted."}
              </p>
            </div>
          </Panel>
        </div>
      </div>
    </AppShell>
  );
}
