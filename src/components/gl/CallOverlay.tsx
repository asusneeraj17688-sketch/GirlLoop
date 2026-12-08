import { useEffect, useRef, useState } from "react";
import {
  Ban,
  Flag,
  Maximize2,
  Mic,
  MicOff,
  Minimize2,
  Phone,
  PhoneCall,
  PhoneOff,
  PictureInPicture2,
  RefreshCw,
  ShieldAlert,
  Video,
  VideoOff,
  Volume2,
  Wifi,
} from "lucide-react";
import { toast } from "sonner";
import { useCall } from "@/context/CallContext";
import { apiRequest } from "@/lib/api-client";

function formatDuration(totalSeconds: number): string {
  const hrs = Math.floor(totalSeconds / 3600);
  const mins = Math.floor((totalSeconds % 3600) / 60);
  const secs = totalSeconds % 60;
  const mm = String(mins).padStart(2, "0");
  const ss = String(secs).padStart(2, "0");
  return hrs > 0 ? `${hrs}:${mm}:${ss}` : `${mm}:${ss}`;
}

export function CallOverlay() {
  const {
    activeCall,
    incomingCall,
    localStream,
    remoteStream,
    muted,
    cameraOff,
    peerMuted,
    peerCameraOff,
    minimized,
    elapsedSeconds,
    micPermission,
    cameraPermission,
    connectionQuality,
    canSwitchCamera,
    audioOutputs,
    selectedAudioOutputId,
    supportsAudioOutputSelect,
    supportsPiP,
    callError,
    acceptIncomingCall,
    declineIncomingCall,
    endCall,
    toggleMute,
    toggleCamera,
    switchCamera,
    setAudioOutput,
    toggleMinimized,
    registerRemoteAudioElement,
    registerRemoteVideoElement,
  } = useCall();

  const [reportOpen, setReportOpen] = useState(false);
  const [reportReason, setReportReason] = useState("Inappropriate behavior");
  const [reportDetails, setReportDetails] = useState("");
  const [isFullscreen, setIsFullscreen] = useState(false);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteAudioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    if (localVideoRef.current) {
      localVideoRef.current.srcObject = localStream;
    }
  }, [localStream, minimized, activeCall?.callType]);

  useEffect(() => {
    if (remoteVideoRef.current) {
      remoteVideoRef.current.srcObject = remoteStream;
    }
    if (remoteAudioRef.current) {
      remoteAudioRef.current.srcObject = remoteStream;
    }
  }, [remoteStream, minimized, activeCall?.callType]);

  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener("fullscreenchange", onFsChange);
    return () => document.removeEventListener("fullscreenchange", onFsChange);
  }, []);

  const toggleFullscreen = async () => {
    const el = containerRef.current;
    if (!el) return;
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      } else {
        await el.requestFullscreen();
      }
    } catch {
      toast.error("Fullscreen is not supported in this view.");
    }
  };

  const togglePiP = async () => {
    const videoEl = remoteVideoRef.current;
    if (!videoEl || !supportsPiP) return;
    try {
      if (document.pictureInPictureElement) {
        await document.exitPictureInPicture();
      } else {
        await videoEl.requestPictureInPicture();
      }
    } catch {
      toast.error("Picture-in-picture could not start until video is playing.");
    }
  };

  const handleBlockDuringCall = async (targetId: string, username: string) => {
    await apiRequest("/api/friends/block", {
      method: "POST",
      body: JSON.stringify({ userId: targetId }),
    }).catch(() => {});
    await endCall();
    toast.success(`Blocked ${username} and ended the call.`);
  };

  const handleSubmitReport = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetId = activeCall?.peer?.id ?? incomingCall?.caller.id;
    if (!targetId) return;
    try {
      await apiRequest("/api/reports/call", {
        method: "POST",
        body: JSON.stringify({
          reportedUserId: targetId,
          callId: activeCall?.id ?? incomingCall?.call.id ?? null,
          callType: activeCall?.callType ?? incomingCall?.call.callType ?? null,
          reason: reportReason,
          details: reportDetails,
        }),
      });
      toast.success("Report submitted to moderators.");
      setReportOpen(false);
      setReportDetails("");
    } catch {
      toast.error("Could not submit report.");
    }
  };

  const statusText = activeCall
    ? {
        calling: "Calling…",
        ringing: "Ringing…",
        connecting: "Connecting…",
        connected: formatDuration(elapsedSeconds),
        reconnecting: "Reconnecting…",
        declined: "Declined",
        missed: "Missed",
        busy: "User busy",
        ended: "Ended",
        failed: "Connection failed",
      }[activeCall.status]
    : "";

  const qualityBadgeColor = {
    good: "text-success",
    fair: "text-chart-4",
    poor: "text-destructive",
    unknown: "text-muted-foreground",
  }[connectionQuality.level];

  return (
    <>
      {/* Hidden audio element always mounted during active call so audio keeps playing when minimized */}
      {activeCall && (
        <audio
          ref={(el) => {
            remoteAudioRef.current = el;
            registerRemoteAudioElement(el);
          }}
          autoPlay
          playsInline
          className="hidden"
        />
      )}

      {/* Incoming Call Modal (Never auto-activates mic or camera until accepted) */}
      {incomingCall && !activeCall && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Incoming call"
          className="fixed inset-0 z-50 grid place-items-center bg-background/80 p-4 backdrop-blur-md"
        >
          <div className="w-full max-w-sm rounded-3xl border border-border bg-card p-6 text-center shadow-2xl">
            <div className="mx-auto grid h-20 w-20 place-items-center rounded-full bg-gradient-brand text-2xl font-bold text-primary-foreground shadow-glow">
              {incomingCall.caller.avatarUrl ? (
                <img
                  src={incomingCall.caller.avatarUrl}
                  alt={incomingCall.caller.username}
                  className="h-full w-full rounded-full object-cover"
                />
              ) : (
                incomingCall.caller.username.slice(0, 1).toUpperCase()
              )}
            </div>
            <p className="mt-4 inline-flex items-center gap-1.5 rounded-full bg-accent px-3 py-1 text-xs font-medium text-primary">
              {incomingCall.call.callType === "video" ? (
                <>
                  <Video className="h-3.5 w-3.5" /> Incoming video call
                </>
              ) : (
                <>
                  <PhoneCall className="h-3.5 w-3.5" /> Incoming audio call
                </>
              )}
            </p>
            <h2 className="mt-3 font-display text-2xl font-bold">{incomingCall.caller.username}</h2>
            <p className="mt-1 text-xs text-muted-foreground">
              Your microphone and camera stay off until you tap Accept.
            </p>

            <div className="mt-6 grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => void declineIncomingCall()}
                className="inline-flex items-center justify-center gap-2 rounded-2xl border border-destructive/40 bg-destructive/15 py-3 font-semibold text-destructive hover:bg-destructive/25"
              >
                <PhoneOff className="h-4 w-4" /> Decline
              </button>
              <button
                type="button"
                onClick={() => void acceptIncomingCall()}
                className="inline-flex items-center justify-center gap-2 rounded-2xl bg-success py-3 font-semibold text-background shadow-glow hover:opacity-90"
              >
                {incomingCall.call.callType === "video" ? (
                  <Video className="h-4 w-4" />
                ) : (
                  <Phone className="h-4 w-4" />
                )}
                Accept
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Minimized Floating Call Bar */}
      {activeCall && minimized && (
        <div className="fixed bottom-20 right-4 z-50 flex items-center gap-3 rounded-2xl border border-border bg-card/95 px-4 py-3 shadow-2xl backdrop-blur md:bottom-5">
          <span className="grid h-10 w-10 place-items-center rounded-full bg-gradient-brand font-bold text-primary-foreground">
            {(activeCall.peer?.username ?? "F").slice(0, 1).toUpperCase()}
          </span>
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold">
              {activeCall.peer?.username ?? "Friend"}
            </p>
            <p className="text-xs text-muted-foreground">
              {activeCall.callType === "video" ? "Video" : "Audio"} · {statusText}
            </p>
          </div>
          <button
            type="button"
            onClick={toggleMute}
            aria-label={muted ? "Unmute microphone" : "Mute microphone"}
            className={`rounded-xl p-2 ${muted ? "bg-destructive/20 text-destructive" : "bg-accent text-foreground"}`}
          >
            {muted ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
          </button>
          <button
            type="button"
            onClick={toggleMinimized}
            aria-label="Expand call"
            className="rounded-xl bg-accent p-2 text-foreground hover:bg-accent/80"
          >
            <Maximize2 className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => void endCall()}
            aria-label="End call"
            className="rounded-xl bg-destructive p-2 text-destructive-foreground"
          >
            <PhoneOff className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Full Active Call Screen (Audio or Video) */}
      {activeCall && !minimized && (
        <div
          ref={containerRef}
          role="dialog"
          aria-modal="true"
          aria-label={activeCall.callType === "video" ? "Video call" : "Audio call"}
          className="fixed inset-0 z-50 flex h-dvh min-h-0 flex-col overflow-hidden bg-background"
        >
          {/* Top Bar */}
          <header className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-border bg-card/80 px-4 pb-3 pt-[calc(0.75rem+env(safe-area-inset-top))] backdrop-blur md:px-6">
            <div className="flex items-center gap-3">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-accent px-2.5 py-1 text-xs font-medium">
                {activeCall.callType === "video" ? (
                  <Video className="h-3.5 w-3.5 text-primary" />
                ) : (
                  <Phone className="h-3.5 w-3.5 text-primary" />
                )}
                {activeCall.callType === "video" ? "Video call" : "Audio call"}
              </span>
              <span className="font-display font-semibold">
                {activeCall.peer?.username ?? "Friend"}
              </span>
              <span className="text-xs text-muted-foreground">{statusText}</span>
            </div>

            <div className="flex items-center gap-2 text-xs">
              <span className={`inline-flex items-center gap-1 ${qualityBadgeColor}`}>
                <Wifi className="h-3.5 w-3.5" />
                {connectionQuality.level === "unknown"
                  ? "WebRTC"
                  : `${connectionQuality.level}${connectionQuality.rttMs !== null ? ` (${connectionQuality.rttMs}ms)` : ""}`}
              </span>
              <span className="hidden rounded-full border border-border px-2 py-0.5 text-muted-foreground sm:inline">
                Mic: {micPermission}
                {activeCall.callType === "video" ? ` · Cam: ${cameraPermission}` : ""}
              </span>
              {activeCall.peer && (
                <>
                  <button
                    type="button"
                    onClick={() => setReportOpen(true)}
                    title="Report abuse"
                    className="inline-flex items-center gap-1 rounded-lg border border-border px-2.5 py-1.5 hover:bg-accent"
                  >
                    <Flag className="h-3.5 w-3.5" />
                    <span className="hidden sm:inline">Report</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      void handleBlockDuringCall(activeCall.peer!.id, activeCall.peer!.username)
                    }
                    title="Block user"
                    className="inline-flex items-center gap-1 rounded-lg border border-destructive/40 px-2.5 py-1.5 text-destructive hover:bg-destructive/15"
                  >
                    <Ban className="h-3.5 w-3.5" />
                    <span className="hidden sm:inline">Block</span>
                  </button>
                </>
              )}
              <button
                type="button"
                onClick={toggleMinimized}
                aria-label="Minimize call"
                className="rounded-lg border border-border p-1.5 hover:bg-accent"
              >
                <Minimize2 className="h-4 w-4" />
              </button>
            </div>
          </header>

          {callError && (
            <div className="flex items-center justify-center gap-2 bg-destructive/15 px-4 py-2 text-xs text-destructive">
              <ShieldAlert className="h-4 w-4" />
              <span>{callError}</span>
            </div>
          )}

          {/* Main Stage */}
          {activeCall.callType === "audio" ? (
            <div className="relative flex flex-1 flex-col items-center justify-center px-6 text-center">
              <div
                aria-hidden
                className="pointer-events-none absolute h-72 w-72 rounded-full bg-gradient-brand opacity-20 blur-3xl"
              />
              <div
                className={`relative grid h-32 w-32 place-items-center rounded-full bg-gradient-brand text-4xl font-bold text-primary-foreground shadow-glow ${
                  activeCall.status === "calling" || activeCall.status === "ringing"
                    ? "animate-pulse"
                    : ""
                }`}
              >
                {activeCall.peer?.avatarUrl ? (
                  <img
                    src={activeCall.peer.avatarUrl}
                    alt={activeCall.peer.username}
                    className="h-full w-full rounded-full object-cover"
                  />
                ) : (
                  (activeCall.peer?.username ?? "F").slice(0, 1).toUpperCase()
                )}
              </div>
              <h2 className="relative mt-6 font-display text-3xl font-bold">
                {activeCall.peer?.username ?? "Friend"}
              </h2>
              <p className="relative mt-2 text-sm text-muted-foreground">{statusText}</p>
              {peerMuted && (
                <p className="relative mt-3 inline-flex items-center gap-1.5 rounded-full border border-border bg-card px-3 py-1 text-xs text-muted-foreground">
                  <MicOff className="h-3.5 w-3.5" /> {activeCall.peer?.username} is muted
                </p>
              )}
              {activeCall.status === "reconnecting" && (
                <p className="relative mt-3 inline-flex items-center gap-1.5 rounded-full bg-chart-4/20 px-3 py-1 text-xs text-chart-4">
                  <RefreshCw className="h-3.5 w-3.5 animate-spin" /> Reconnecting audio…
                </p>
              )}
            </div>
          ) : (
            <div className="relative min-h-0 flex-1 overflow-hidden bg-black/90">
              {/* Remote Video */}
              <video
                ref={(el) => {
                  remoteVideoRef.current = el;
                  registerRemoteVideoElement(el);
                }}
                autoPlay
                playsInline
                className={`h-full w-full object-cover ${
                  !remoteStream || remoteStream.getVideoTracks().length === 0 || peerCameraOff
                    ? "opacity-20"
                    : "opacity-100"
                }`}
              />

              {(!remoteStream || remoteStream.getVideoTracks().length === 0 || peerCameraOff) && (
                <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
                  <div className="grid h-24 w-24 place-items-center rounded-full bg-gradient-brand text-3xl font-bold text-primary-foreground shadow-glow">
                    {(activeCall.peer?.username ?? "F").slice(0, 1).toUpperCase()}
                  </div>
                  <p className="mt-3 font-display text-xl font-semibold">
                    {activeCall.peer?.username ?? "Friend"}
                  </p>
                  <p className="mt-1 text-sm text-muted-foreground">
                    {peerCameraOff ? "Camera is off" : statusText}
                  </p>
                </div>
              )}

              {peerMuted && (
                <div className="absolute left-4 top-4 inline-flex items-center gap-1.5 rounded-full bg-background/80 px-3 py-1 text-xs backdrop-blur">
                  <MicOff className="h-3.5 w-3.5 text-destructive" />
                  {activeCall.peer?.username} muted
                </div>
              )}

              {activeCall.status === "reconnecting" && (
                <div className="absolute left-1/2 top-4 -translate-x-1/2 inline-flex items-center gap-1.5 rounded-full bg-chart-4/90 px-3 py-1 text-xs font-medium text-background">
                  <RefreshCw className="h-3.5 w-3.5 animate-spin" /> Reconnecting video…
                </div>
              )}

              {/* Small Local Camera Preview */}
              <div className="absolute bottom-3 right-3 h-28 w-20 overflow-hidden rounded-2xl border border-border bg-card shadow-xl sm:bottom-4 sm:right-4 sm:h-44 sm:w-36 md:h-48 md:w-64">
                <video
                  ref={localVideoRef}
                  autoPlay
                  muted
                  playsInline
                  className={`h-full w-full -scale-x-100 object-cover ${
                    cameraOff ? "hidden" : "block"
                  }`}
                />
                {cameraOff && (
                  <div className="grid h-full w-full place-items-center text-xs text-muted-foreground">
                    <div className="text-center">
                      <VideoOff className="mx-auto mb-1 h-5 w-5" />
                      Camera off
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Call Controls Bar */}
          <footer className="flex shrink-0 flex-wrap items-center justify-center gap-2 border-t border-border bg-card/90 px-3 pt-3 pb-[calc(1rem+env(safe-area-inset-bottom))] backdrop-blur sm:gap-3 sm:px-4">
            <button
              type="button"
              onClick={toggleMute}
              aria-label={muted ? "Unmute microphone" : "Mute microphone"}
              className={`inline-flex items-center gap-2 rounded-2xl px-4 py-3 text-sm font-medium transition-colors ${
                muted
                  ? "bg-destructive/20 text-destructive"
                  : "border border-border bg-background hover:bg-accent"
              }`}
            >
              {muted ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
              <span>{muted ? "Unmute" : "Mute"}</span>
            </button>

            {activeCall.callType === "video" && (
              <>
                <button
                  type="button"
                  onClick={toggleCamera}
                  aria-label={cameraOff ? "Turn camera on" : "Turn camera off"}
                  className={`inline-flex items-center gap-2 rounded-2xl px-4 py-3 text-sm font-medium transition-colors ${
                    cameraOff
                      ? "bg-destructive/20 text-destructive"
                      : "border border-border bg-background hover:bg-accent"
                  }`}
                >
                  {cameraOff ? <VideoOff className="h-4 w-4" /> : <Video className="h-4 w-4" />}
                  <span>{cameraOff ? "Camera on" : "Camera off"}</span>
                </button>

                {canSwitchCamera && (
                  <button
                    type="button"
                    onClick={() => void switchCamera()}
                    aria-label="Switch camera"
                    className="inline-flex items-center gap-2 rounded-2xl border border-border bg-background px-4 py-3 text-sm font-medium hover:bg-accent"
                  >
                    <RefreshCw className="h-4 w-4" />
                    <span className="hidden sm:inline">Switch cam</span>
                  </button>
                )}

                {supportsPiP && (
                  <button
                    type="button"
                    onClick={() => void togglePiP()}
                    aria-label="Picture in picture"
                    className="inline-flex items-center gap-2 rounded-2xl border border-border bg-background px-4 py-3 text-sm font-medium hover:bg-accent"
                  >
                    <PictureInPicture2 className="h-4 w-4" />
                    <span className="hidden sm:inline">PiP</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => void toggleFullscreen()}
                  aria-label={isFullscreen ? "Exit fullscreen" : "Enter fullscreen"}
                  className="inline-flex items-center gap-2 rounded-2xl border border-border bg-background px-4 py-3 text-sm font-medium hover:bg-accent"
                >
                  {isFullscreen ? (
                    <Minimize2 className="h-4 w-4" />
                  ) : (
                    <Maximize2 className="h-4 w-4" />
                  )}
                  <span className="hidden sm:inline">
                    {isFullscreen ? "Exit full" : "Fullscreen"}
                  </span>
                </button>
              </>
            )}

            {supportsAudioOutputSelect && audioOutputs.length > 0 && (
              <label className="inline-flex items-center gap-2 rounded-2xl border border-border bg-background px-3 py-2.5 text-sm">
                <Volume2 className="h-4 w-4 text-muted-foreground" />
                <select
                  aria-label="Speaker output"
                  value={selectedAudioOutputId}
                  onChange={(e) => setAudioOutput(e.target.value)}
                  className="max-w-[140px] bg-transparent text-xs outline-hidden"
                >
                  <option value="">Default speaker</option>
                  {audioOutputs.map((dev, idx) => (
                    <option key={dev.deviceId || idx} value={dev.deviceId}>
                      {dev.label || `Speaker ${idx + 1}`}
                    </option>
                  ))}
                </select>
              </label>
            )}

            <button
              type="button"
              onClick={() => void endCall()}
              aria-label="End call"
              className="inline-flex items-center gap-2 rounded-2xl bg-destructive px-6 py-3 text-sm font-semibold text-destructive-foreground shadow-lg hover:opacity-90"
            >
              <PhoneOff className="h-4 w-4" />
              <span>End call</span>
            </button>
          </footer>

          {/* Abuse Report Modal inside Call */}
          {reportOpen && (
            <div className="fixed inset-0 z-60 grid place-items-center bg-background/80 p-4 backdrop-blur-sm">
              <form
                onSubmit={(e) => void handleSubmitReport(e)}
                className="w-full max-w-md space-y-4 rounded-2xl border border-border bg-card p-6"
              >
                <h3 className="font-display text-lg font-semibold">Report call safety issue</h3>
                <label className="block text-sm">
                  Reason
                  <select
                    value={reportReason}
                    onChange={(e) => setReportReason(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-input bg-background px-3 py-2 text-sm"
                  >
                    <option>Inappropriate behavior</option>
                    <option>Harassment or bullying</option>
                    <option>Unsafe content on camera</option>
                    <option>Suspected age misrepresentation</option>
                    <option>Spam or unwanted calls</option>
                  </select>
                </label>
                <label className="block text-sm">
                  Details (optional)
                  <textarea
                    rows={3}
                    value={reportDetails}
                    onChange={(e) => setReportDetails(e.target.value)}
                    placeholder="Describe what happened..."
                    className="mt-1 w-full rounded-lg border border-input bg-background px-3 py-2 text-sm"
                  />
                </label>
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setReportOpen(false)}
                    className="rounded-lg border border-border px-4 py-2 text-sm"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="rounded-lg bg-destructive px-4 py-2 text-sm font-medium text-destructive-foreground"
                  >
                    Submit report
                  </button>
                </div>
              </form>
            </div>
          )}
        </div>
      )}
    </>
  );
}
