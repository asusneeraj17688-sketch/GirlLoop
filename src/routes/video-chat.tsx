import { createFileRoute, Link } from "@tanstack/react-router";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  Ban,
  Camera,
  Crown,
  Filter,
  Flag,
  Loader2,
  Lock,
  Maximize2,
  Mic,
  MicOff,
  Minimize2,
  PhoneOff,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  SkipForward,
  Video,
  VideoOff,
  Wifi,
} from "lucide-react";
import { toast } from "sonner";
import { AppShell, Panel } from "@/components/gl/AppShell";
import type { ConnectionQuality, MediaPermissionState } from "@/context/CallContext";
import { useAuth } from "@/context/AuthContext";
import { ApiRequestError, apiRequest, getMemoryBearerToken } from "@/lib/api-client";
import { PREFERRED_ADULT_AGE_RANGES, PREFERRED_MATCH_GENDER_OPTIONS } from "@/lib/demo-data";
import type {
  IceConfigResponse,
  PreferredAdultAgeRange,
  PreferredMatchGender,
  RandomVideoAvailability,
  RandomVideoSession,
  RandomVideoSignalPayload,
} from "@/lib/types";
import { pageHead } from "@/lib/seo";

export const Route = createFileRoute("/video-chat")({
  head: () =>
    pageHead("Random Video Chat", "Meet someone new through live 18+ WebRTC video on GirlLoop."),
  component: RandomVideoChatPage,
});

function formatDuration(totalSeconds: number): string {
  const hrs = Math.floor(totalSeconds / 3600);
  const mins = Math.floor((totalSeconds % 3600) / 60);
  const secs = totalSeconds % 60;
  const mm = String(mins).padStart(2, "0");
  const ss = String(secs).padStart(2, "0");
  return hrs > 0 ? `${hrs}:${mm}:${ss}` : `${mm}:${ss}`;
}

function describeDeviceError(err: unknown): string {
  const name = err instanceof DOMException ? err.name : "";
  if (name === "NotAllowedError" || name === "PermissionDeniedError") {
    return "Camera and microphone permissions were denied. Please allow access in your browser site settings and try again.";
  }
  if (name === "NotFoundError" || name === "DevicesNotFoundError") {
    return "No camera or microphone was detected on this device.";
  }
  if (name === "NotReadableError" || name === "TrackStartError") {
    return "Your camera or microphone is currently busy in another application.";
  }
  return "Unable to start camera and microphone. Check browser permissions and try again.";
}

type UiStage = "consent" | "ready" | "searching" | "connected";

function RandomVideoChatPage() {
  const { user, callingSettings, premiumSettings, subscribeRealtime } = useAuth();

  const [availability, setAvailability] = useState<RandomVideoAvailability | null>(null);
  const [stage, setStage] = useState<UiStage>("consent");
  const [session, setSession] = useState<RandomVideoSession | null>(null);
  const [permissionError, setPermissionError] = useState<string | null>(null);
  const [requestingMedia, setRequestingMedia] = useState(false);

  const [preferredGender, setPreferredGender] = useState<PreferredMatchGender>(
    user?.preferredMatchGender ?? "any",
  );
  const [preferredAgeRange, setPreferredAgeRange] = useState<PreferredAdultAgeRange>(
    user?.preferredMatchAgeRange ?? "any",
  );

  const [micPermission, setMicPermission] = useState<MediaPermissionState>("unknown");
  const [cameraPermission, setCameraPermission] = useState<MediaPermissionState>("unknown");

  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [remoteStream, setRemoteStream] = useState<MediaStream | null>(null);
  const [muted, setMuted] = useState(false);
  const [cameraOff, setCameraOff] = useState(false);
  const [peerMuted, setPeerMuted] = useState(false);
  const [peerCameraOff, setPeerCameraOff] = useState(false);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [isFullscreen, setIsFullscreen] = useState(false);

  const [videoInputs, setVideoInputs] = useState<MediaDeviceInfo[]>([]);
  const [videoDeviceIdx, setVideoDeviceIdx] = useState(0);
  const [facingMode, setFacingMode] = useState<"user" | "environment">("user");

  const [quality, setQuality] = useState<ConnectionQuality>({
    level: "unknown",
    rttMs: null,
    packetLossPct: null,
  });

  const [reportOpen, setReportOpen] = useState(false);
  const [reportReason, setReportReason] = useState("Inappropriate video or behavior");
  const [reportDetails, setReportDetails] = useState("");

  const containerRef = useRef<HTMLDivElement | null>(null);
  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteVideoRef = useRef<HTMLVideoElement | null>(null);

  const pcRef = useRef<RTCPeerConnection | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const remoteStreamRef = useRef<MediaStream | null>(null);
  const sessionRef = useRef<RandomVideoSession | null>(null);
  const stageRef = useRef<UiStage>("consent");
  const pendingCandidatesRef = useRef<RTCIceCandidateInit[]>([]);
  const offerSentRef = useRef(false);
  const reconnectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  sessionRef.current = session;
  stageRef.current = stage;

  const isAdultEligible =
    Boolean(user?.ageVerified) &&
    user?.ageGroup === "adult" &&
    !user.isBanned &&
    !user.callRestricted &&
    !user.randomVideoRestricted &&
    callingSettings.randomVideoEnabled;

  const isRegistered = Boolean(user && !user.isGuest);
  const canUsePremiumFilters = Boolean(isAdultEligible && isRegistered && user?.isPremium);

  useEffect(() => {
    if (user?.preferredMatchGender) setPreferredGender(user.preferredMatchGender);
    if (user?.preferredMatchAgeRange) setPreferredAgeRange(user.preferredMatchAgeRange);
  }, [user?.preferredMatchGender, user?.preferredMatchAgeRange]);

  const refreshAvailability = useCallback(async () => {
    try {
      const data = await apiRequest<RandomVideoAvailability>("/api/random-video/availability");
      setAvailability(data);
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    void refreshAvailability();
    const timer = setInterval(() => {
      void refreshAvailability();
    }, 5000);
    return () => clearInterval(timer);
  }, [refreshAvailability, callingSettings.randomVideoEnabled, user?.id]);

  // Query permission status silently without auto-activating media devices
  useEffect(() => {
    if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
      setMicPermission("unavailable");
      setCameraPermission("unavailable");
      return;
    }
    if (!navigator.permissions?.query) return;

    void navigator.permissions
      .query({ name: "microphone" as PermissionName })
      .then((res) => {
        setMicPermission(res.state as MediaPermissionState);
        res.onchange = () => setMicPermission(res.state as MediaPermissionState);
      })
      .catch(() => {});

    void navigator.permissions
      .query({ name: "camera" as PermissionName })
      .then((res) => {
        setCameraPermission(res.state as MediaPermissionState);
        res.onchange = () => setCameraPermission(res.state as MediaPermissionState);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (localVideoRef.current) {
      localVideoRef.current.srcObject = localStream;
    }
  }, [localStream, stage]);

  useEffect(() => {
    if (remoteVideoRef.current) {
      remoteVideoRef.current.srcObject = remoteStream;
    }
  }, [remoteStream, stage]);

  useEffect(() => {
    const onFsChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange", onFsChange);
    return () => document.removeEventListener("fullscreenchange", onFsChange);
  }, []);

  const closePeerOnly = useCallback(() => {
    if (reconnectTimerRef.current) {
      clearTimeout(reconnectTimerRef.current);
      reconnectTimerRef.current = null;
    }
    if (remoteStreamRef.current) {
      for (const t of remoteStreamRef.current.getTracks()) t.stop();
      remoteStreamRef.current = null;
      setRemoteStream(null);
    }
    if (pcRef.current) {
      pcRef.current.onicecandidate = null;
      pcRef.current.ontrack = null;
      pcRef.current.oniceconnectionstatechange = null;
      pcRef.current.onconnectionstatechange = null;
      pcRef.current.close();
      pcRef.current = null;
    }
    pendingCandidatesRef.current = [];
    offerSentRef.current = false;
    setPeerMuted(false);
    setPeerCameraOff(false);
    setElapsedSeconds(0);
    setQuality({ level: "unknown", rttMs: null, packetLossPct: null });
  }, []);

  const stopAllMedia = useCallback(() => {
    closePeerOnly();
    if (localStreamRef.current) {
      for (const t of localStreamRef.current.getTracks()) t.stop();
      localStreamRef.current = null;
      setLocalStream(null);
    }
    setMuted(false);
    setCameraOff(false);
  }, [closePeerOnly]);

  // Explicitly request camera & microphone ONLY when user taps Allow
  const requestCameraAndMic = async () => {
    if (!isAdultEligible) return;
    if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
      setPermissionError("Your browser does not support camera and microphone access.");
      return;
    }
    setRequestingMedia(true);
    setPermissionError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true },
        video: {
          width: { ideal: 1280 },
          height: { ideal: 720 },
          facingMode: "user",
        },
      });
      localStreamRef.current = stream;
      setLocalStream(stream);
      setMuted(false);
      setCameraOff(false);
      setMicPermission("granted");
      setCameraPermission("granted");

      const devices = await navigator.mediaDevices.enumerateDevices().catch(() => []);
      setVideoInputs(devices.filter((d) => d.kind === "videoinput"));

      setStage("ready");
    } catch (err) {
      const msg = describeDeviceError(err);
      setPermissionError(msg);
      if (err instanceof DOMException && err.name === "NotAllowedError") {
        setMicPermission("denied");
        setCameraPermission("denied");
      }
      toast.error(msg);
    } finally {
      setRequestingMedia(false);
    }
  };

  const sendSignal = useCallback(
    async (
      sessionId: string,
      signalType: RandomVideoSignalPayload["signalType"],
      payload: Record<string, unknown>,
    ) => {
      await apiRequest(`/api/random-video/${encodeURIComponent(sessionId)}/signal`, {
        method: "POST",
        body: JSON.stringify({ signalType, payload }),
      }).catch(() => {});
    },
    [],
  );

  const setupPeerConnection = useCallback(
    async (activeSession: RandomVideoSession) => {
      if (!user || !localStreamRef.current) return;
      closePeerOnly();

      const iceConfig = await apiRequest<IceConfigResponse>("/api/calls/ice-config", {
        method: "POST",
      });
      if (sessionRef.current?.id !== activeSession.id) return;

      const pc = new RTCPeerConnection({ iceServers: iceConfig.iceServers });
      pcRef.current = pc;

      for (const track of localStreamRef.current.getTracks()) {
        pc.addTrack(track, localStreamRef.current);
      }

      const incomingStream = new MediaStream();
      remoteStreamRef.current = incomingStream;
      setRemoteStream(incomingStream);

      pc.ontrack = (event) => {
        const target = remoteStreamRef.current;
        if (!target) return;
        for (const t of event.streams[0]?.getTracks() ?? [event.track]) {
          if (!target.getTracks().some((existing) => existing.id === t.id)) {
            target.addTrack(t);
          }
        }
        setRemoteStream(new MediaStream(target.getTracks()));
      };

      pc.onicecandidate = (event) => {
        if (event.candidate) {
          void sendSignal(activeSession.id, "ice-candidate", {
            candidate: event.candidate.toJSON(),
          });
        }
      };

      pc.oniceconnectionstatechange = () => {
        const state = pc.iceConnectionState;
        if (state === "connected" || state === "completed") {
          if (reconnectTimerRef.current) {
            clearTimeout(reconnectTimerRef.current);
            reconnectTimerRef.current = null;
          }
          void apiRequest(`/api/random-video/${encodeURIComponent(activeSession.id)}/connected`, {
            method: "POST",
          })
            .then((res: unknown) => {
              const typed = res as { session: RandomVideoSession };
              if (sessionRef.current?.id === typed.session.id) setSession(typed.session);
            })
            .catch(() => {});
        } else if (state === "disconnected") {
          void apiRequest(
            `/api/random-video/${encodeURIComponent(activeSession.id)}/reconnecting`,
            {
              method: "POST",
            },
          ).catch(() => {});
          if (!reconnectTimerRef.current) {
            reconnectTimerRef.current = setTimeout(() => {
              if (pcRef.current && sessionRef.current?.id === activeSession.id) {
                try {
                  pcRef.current.restartIce();
                } catch {
                  // ignore
                }
              }
            }, 3000);
          }
        } else if (state === "failed") {
          void apiRequest(
            `/api/random-video/${encodeURIComponent(activeSession.id)}/reconnecting`,
            {
              method: "POST",
            },
          ).catch(() => {});
          try {
            pc.restartIce();
          } catch {
            // ignore
          }
        }
      };

      // Caller starts WebRTC offer automatically once matched
      if (activeSession.callerId === user.id && !offerSentRef.current) {
        offerSentRef.current = true;
        const offer = await pc.createOffer({
          offerToReceiveAudio: true,
          offerToReceiveVideo: true,
        });
        await pc.setLocalDescription(offer);
        await sendSignal(activeSession.id, "offer", {
          sdp: offer.sdp,
          type: offer.type,
        });
      }
    },
    [closePeerOnly, sendSignal, user],
  );

  // Realtime event listener for queue match, state updates, and WebRTC signaling
  useEffect(() => {
    if (!user) return;
    return subscribeRealtime((event) => {
      if (event.type === "random-video:matched") {
        setSession(event.session);
        setStage("connected");
        void setupPeerConnection(event.session);
      } else if (event.type === "random-video:state") {
        const updated = event.session;
        if (sessionRef.current?.id !== updated.id) return;
        setSession(updated);
        if (updated.status === "ended" || updated.status === "failed") {
          closePeerOnly();
          setSession(null);
          if (stageRef.current === "connected") {
            toast.info(
              updated.endReason === "next_skipped"
                ? "Partner skipped to next user."
                : "Partner disconnected.",
            );
            setStage(localStreamRef.current ? "ready" : "consent");
          }
        }
      } else if (event.type === "random-video:signal") {
        const sig = event.signal;
        if (sessionRef.current?.id !== sig.sessionId) return;
        const pc = pcRef.current;

        if (sig.signalType === "media-state") {
          if (typeof sig.payload["muted"] === "boolean") setPeerMuted(sig.payload["muted"]);
          if (typeof sig.payload["cameraOff"] === "boolean")
            setPeerCameraOff(sig.payload["cameraOff"]);
          return;
        }

        if (sig.signalType === "hangup") {
          closePeerOnly();
          setSession(null);
          setStage(localStreamRef.current ? "ready" : "consent");
          return;
        }

        if (!pc) return;

        if (sig.signalType === "offer") {
          const sdp = sig.payload["sdp"];
          const type = sig.payload["type"];
          if (typeof sdp !== "string" || typeof type !== "string") return;
          void (async () => {
            await pc.setRemoteDescription(
              new RTCSessionDescription({ type: type as RTCSdpType, sdp }),
            );
            for (const cand of pendingCandidatesRef.current) {
              await pc.addIceCandidate(new RTCIceCandidate(cand)).catch(() => {});
            }
            pendingCandidatesRef.current = [];
            const answer = await pc.createAnswer();
            await pc.setLocalDescription(answer);
            await sendSignal(sig.sessionId, "answer", {
              sdp: answer.sdp,
              type: answer.type,
            });
          })();
        } else if (sig.signalType === "answer") {
          const sdp = sig.payload["sdp"];
          const type = sig.payload["type"];
          if (typeof sdp !== "string" || typeof type !== "string") return;
          void (async () => {
            await pc.setRemoteDescription(
              new RTCSessionDescription({ type: type as RTCSdpType, sdp }),
            );
            for (const cand of pendingCandidatesRef.current) {
              await pc.addIceCandidate(new RTCIceCandidate(cand)).catch(() => {});
            }
            pendingCandidatesRef.current = [];
          })();
        } else if (sig.signalType === "ice-candidate") {
          const cand = sig.payload["candidate"] as RTCIceCandidateInit | undefined;
          if (!cand) return;
          if (pc.remoteDescription) {
            void pc.addIceCandidate(new RTCIceCandidate(cand)).catch(() => {});
          } else {
            pendingCandidatesRef.current.push(cand);
          }
        }
      }
    });
  }, [closePeerOnly, sendSignal, setupPeerConnection, subscribeRealtime, user]);

  const sessionId = session?.id ?? null;
  const sessionStatus = session?.status ?? null;
  const sessionConnectedAt = session?.connectedAt ?? null;

  // Call duration timer
  useEffect(() => {
    if (!sessionId || sessionStatus !== "connected") return undefined;
    const baseMs = sessionConnectedAt ? new Date(sessionConnectedAt).getTime() : Date.now();
    const tick = () => setElapsedSeconds(Math.max(0, Math.floor((Date.now() - baseMs) / 1000)));
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [sessionId, sessionStatus, sessionConnectedAt]);

  // Queue & active session heartbeats
  useEffect(() => {
    if (stage === "searching") {
      const timer = setInterval(() => {
        void apiRequest("/api/random-video/queue-heartbeat", { method: "POST" }).catch(() => {});
      }, 10000);
      return () => clearInterval(timer);
    }
    if (stage === "connected" && sessionId) {
      const timer = setInterval(() => {
        void apiRequest(`/api/random-video/${encodeURIComponent(sessionId)}/heartbeat`, {
          method: "POST",
        }).catch(() => {});
      }, 12000);
      return () => clearInterval(timer);
    }
    return undefined;
  }, [stage, sessionId]);

  // WebRTC network quality sampling via RTCPeerConnection.getStats()
  useEffect(() => {
    if (!sessionId || sessionStatus !== "connected") return undefined;
    const timer = setInterval(() => {
      const pc = pcRef.current;
      if (!pc) return;
      void pc
        .getStats()
        .then((stats) => {
          let rttMs: number | null = null;
          let lossPct: number | null = null;
          stats.forEach((report) => {
            if (
              report.type === "candidate-pair" &&
              (report as RTCStats & { state?: string; nominated?: boolean }).nominated &&
              typeof (report as RTCStats & { currentRoundTripTime?: number })
                .currentRoundTripTime === "number"
            ) {
              rttMs = Math.round(
                ((report as RTCStats & { currentRoundTripTime: number }).currentRoundTripTime ??
                  0) * 1000,
              );
            }
            if (report.type === "inbound-rtp") {
              const r = report as RTCStats & { packetsLost?: number; packetsReceived?: number };
              if (
                typeof r.packetsLost === "number" &&
                typeof r.packetsReceived === "number" &&
                r.packetsLost + r.packetsReceived > 0
              ) {
                lossPct =
                  Math.round((r.packetsLost / (r.packetsLost + r.packetsReceived)) * 1000) / 10;
              }
            }
          });

          let level: ConnectionQuality["level"] = "good";
          if ((rttMs !== null && rttMs > 320) || (lossPct !== null && lossPct > 6)) {
            level = "poor";
          } else if ((rttMs !== null && rttMs > 150) || (lossPct !== null && lossPct > 2)) {
            level = "fair";
          } else if (rttMs === null && lossPct === null) {
            level = "unknown";
          }
          setQuality({ level, rttMs, packetLossPct: lossPct });
        })
        .catch(() => {});
    }, 3000);
    return () => clearInterval(timer);
  }, [sessionId, sessionStatus]);

  // Cleanup on unmount or browser close
  useEffect(() => {
    const cleanupOnLeave = () => {
      const bearer = getMemoryBearerToken();
      const headers: Record<string, string> = {
        "Content-Type": "application/json",
        "X-Requested-With": "GirlLoop",
        ...(bearer ? { Authorization: `Bearer ${bearer}` } : {}),
      };
      if (sessionRef.current) {
        void fetch(`/api/random-video/${encodeURIComponent(sessionRef.current.id)}/end`, {
          method: "POST",
          headers,
          body: JSON.stringify({ reason: "page_unloaded" }),
          keepalive: true,
          credentials: "include",
        }).catch(() => {});
      } else if (stageRef.current === "searching") {
        void fetch("/api/random-video/leave", {
          method: "POST",
          headers,
          keepalive: true,
          credentials: "include",
        }).catch(() => {});
      }
    };

    window.addEventListener("beforeunload", cleanupOnLeave);
    return () => {
      window.removeEventListener("beforeunload", cleanupOnLeave);
      cleanupOnLeave();
      stopAllMedia();
    };
  }, [stopAllMedia]);

  const startMatching = async () => {
    if (!localStreamRef.current) {
      await requestCameraAndMic();
      if (!localStreamRef.current) return;
    }
    try {
      setStage("searching");
      const res = await apiRequest<{
        status: "searching" | "matched";
        session: RandomVideoSession | null;
      }>("/api/random-video/join", {
        method: "POST",
        body: JSON.stringify(canUsePremiumFilters ? { preferredGender, preferredAgeRange } : {}),
      });

      if (res.status === "matched" && res.session) {
        setSession(res.session);
        setStage("connected");
        await setupPeerConnection(res.session);
      }
    } catch (err) {
      setStage("ready");
      toast.error(err instanceof ApiRequestError ? err.message : "Could not start matching.");
    }
  };

  const cancelSearch = async () => {
    await apiRequest("/api/random-video/leave", { method: "POST" }).catch(() => {});
    setStage(localStreamRef.current ? "ready" : "consent");
  };

  const nextUser = async () => {
    const currentId = sessionRef.current?.id;
    closePeerOnly();
    setSession(null);
    setStage("searching");
    try {
      const res = await apiRequest<{
        status: "searching" | "matched";
        session: RandomVideoSession | null;
      }>("/api/random-video/next", {
        method: "POST",
        body: JSON.stringify({
          sessionId: currentId,
          ...(canUsePremiumFilters ? { preferredGender, preferredAgeRange } : {}),
        }),
      });
      if (res.status === "matched" && res.session) {
        setSession(res.session);
        setStage("connected");
        await setupPeerConnection(res.session);
      }
    } catch (err) {
      setStage("ready");
      toast.error(err instanceof ApiRequestError ? err.message : "Could not find next user.");
    }
  };

  const disconnectSession = async () => {
    const active = sessionRef.current;
    if (active) {
      await sendSignal(active.id, "hangup", {});
      await apiRequest(`/api/random-video/${encodeURIComponent(active.id)}/end`, {
        method: "POST",
        body: JSON.stringify({ reason: "hangup" }),
      }).catch(() => {});
    } else if (stage === "searching") {
      await apiRequest("/api/random-video/leave", { method: "POST" }).catch(() => {});
    }
    closePeerOnly();
    setSession(null);
    setStage("ready");
    void refreshAvailability();
  };

  const turnOffDevicesAndReset = async () => {
    await disconnectSession();
    stopAllMedia();
    setStage("consent");
  };

  const toggleMute = () => {
    const stream = localStreamRef.current;
    if (!stream) return;
    const nextMuted = !muted;
    for (const track of stream.getAudioTracks()) track.enabled = !nextMuted;
    setMuted(nextMuted);
    if (sessionRef.current) {
      void sendSignal(sessionRef.current.id, "media-state", {
        muted: nextMuted,
        cameraOff,
      });
    }
  };

  const toggleCamera = () => {
    const stream = localStreamRef.current;
    if (!stream) return;
    const nextOff = !cameraOff;
    for (const track of stream.getVideoTracks()) track.enabled = !nextOff;
    setCameraOff(nextOff);
    if (sessionRef.current) {
      void sendSignal(sessionRef.current.id, "media-state", {
        muted,
        cameraOff: nextOff,
      });
    }
  };

  const switchCamera = async () => {
    const stream = localStreamRef.current;
    if (!stream || !navigator.mediaDevices?.getUserMedia) return;
    try {
      let constraints: MediaTrackConstraints;
      if (videoInputs.length > 1) {
        const nextIdx = (videoDeviceIdx + 1) % videoInputs.length;
        setVideoDeviceIdx(nextIdx);
        constraints = { deviceId: { exact: videoInputs[nextIdx]!.deviceId } };
      } else {
        const nextFacing = facingMode === "user" ? "environment" : "user";
        setFacingMode(nextFacing);
        constraints = { facingMode: { ideal: nextFacing } };
      }

      const fresh = await navigator.mediaDevices.getUserMedia({ video: constraints, audio: false });
      const newTrack = fresh.getVideoTracks()[0];
      if (!newTrack) return;
      newTrack.enabled = !cameraOff;

      const oldTrack = stream.getVideoTracks()[0];
      if (oldTrack) {
        stream.removeTrack(oldTrack);
        oldTrack.stop();
      }
      stream.addTrack(newTrack);
      setLocalStream(new MediaStream(stream.getTracks()));

      const sender = pcRef.current?.getSenders().find((s) => s.track?.kind === "video");
      if (sender) await sender.replaceTrack(newTrack);
    } catch {
      toast.error("Could not switch camera on this device.");
    }
  };

  const toggleFullscreen = async () => {
    const el = containerRef.current;
    if (!el) return;
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await el.requestFullscreen();
    } catch {
      toast.error("Fullscreen is unavailable in this view.");
    }
  };

  const blockCurrentPartner = async () => {
    const peer = session?.peer;
    if (!peer) return;
    await apiRequest("/api/friends/block", {
      method: "POST",
      body: JSON.stringify({ userId: peer.id }),
    }).catch(() => {});
    toast.success(`Blocked ${peer.username}. You won't be matched again.`);
    await disconnectSession();
  };

  const submitReport = async (e: React.FormEvent) => {
    e.preventDefault();
    const peer = session?.peer;
    if (!peer) return;
    try {
      await apiRequest("/api/reports/call", {
        method: "POST",
        body: JSON.stringify({
          source: "random_video",
          reportedUserId: peer.id,
          callId: session.id,
          callType: "random_video",
          reason: reportReason,
          details: reportDetails,
        }),
      });
      toast.success("Report submitted to GirlLoop moderation.");
      setReportOpen(false);
      setReportDetails("");
      await disconnectSession();
    } catch (err) {
      toast.error(err instanceof ApiRequestError ? err.message : "Could not submit report.");
    }
  };

  const canSwitchCamera =
    videoInputs.length > 1 ||
    (typeof navigator !== "undefined" && /Mobi|Android|iPhone|iPad/i.test(navigator.userAgent));

  const qualityColor = {
    good: "text-success",
    fair: "text-chart-4",
    poor: "text-destructive",
    unknown: "text-muted-foreground",
  }[quality.level];

  return (
    <AppShell title="Random Video Chat">
      <div className="mx-auto max-w-5xl space-y-5">
        {/* Age & Moderation Gate for Minors / Disabled / Restricted */}
        {!isAdultEligible ? (
          <Panel>
            <div className="mx-auto max-w-lg py-8 text-center">
              <div className="mx-auto grid h-16 w-16 place-items-center rounded-2xl bg-accent text-primary">
                <Lock className="h-7 w-7" />
              </div>
              <h2 className="mt-4 font-display text-2xl font-bold">
                {user?.ageGroup === "teen"
                  ? "Random Video Chat is 18+ only"
                  : !callingSettings.randomVideoEnabled
                    ? "Random Video Chat is paused"
                    : "Random Video Chat unavailable"}
              </h2>
              <p className="mt-2 text-sm text-muted-foreground">
                {availability?.reasonIfBlocked ??
                  (user?.ageGroup === "teen"
                    ? "For teen safety, strangers cannot start random live video with accounts aged 13–17. You can still use moderated Random Text Chat, Rooms, and Friends."
                    : "This feature is currently unavailable on your account.")}
              </p>
              <div className="mt-6 flex flex-wrap justify-center gap-3">
                <Link
                  to="/chat"
                  className="rounded-xl bg-gradient-brand px-5 py-2.5 text-sm font-semibold text-primary-foreground shadow-glow"
                >
                  Open Random Text Chat
                </Link>
                <Link
                  to="/rooms"
                  className="rounded-xl border border-border px-5 py-2.5 text-sm font-medium hover:bg-accent"
                >
                  Browse moderated rooms
                </Link>
                {user?.ageGroup === "teen" && (
                  <Link
                    to="/settings"
                    className="rounded-xl border border-border px-5 py-2.5 text-sm font-medium hover:bg-accent"
                  >
                    Entered wrong age? Request review
                  </Link>
                )}
              </div>
            </div>
          </Panel>
        ) : stage === "consent" ? (
          <Panel>
            <div className="mx-auto max-w-xl py-6 text-center">
              <div className="mx-auto grid h-16 w-16 place-items-center rounded-2xl bg-gradient-brand text-primary-foreground shadow-glow">
                <Camera className="h-7 w-7" />
              </div>
              <h2 className="mt-4 font-display text-2xl font-bold">
                Camera & Microphone Permission
              </h2>
              <p className="mt-2 text-sm text-muted-foreground">
                GirlLoop never turns on your camera or microphone automatically. Tap below to enable
                your local preview before matching with another verified 18+ adult.
              </p>

              <div className="mt-5 grid grid-cols-2 gap-3 text-left text-xs">
                <div className="rounded-xl border border-border bg-background/60 p-3">
                  <p className="font-medium text-foreground">Camera permission</p>
                  <p className="mt-0.5 capitalize text-muted-foreground">{cameraPermission}</p>
                </div>
                <div className="rounded-xl border border-border bg-background/60 p-3">
                  <p className="font-medium text-foreground">Microphone permission</p>
                  <p className="mt-0.5 capitalize text-muted-foreground">{micPermission}</p>
                </div>
              </div>

              {permissionError && (
                <div className="mt-4 flex items-start gap-2 rounded-xl border border-destructive/40 bg-destructive/10 p-3 text-left text-xs text-destructive">
                  <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{permissionError}</span>
                </div>
              )}

              <div className="mt-6 flex flex-wrap justify-center gap-3">
                <button
                  type="button"
                  disabled={requestingMedia}
                  onClick={() => void requestCameraAndMic()}
                  className="inline-flex items-center gap-2 rounded-xl bg-gradient-brand px-6 py-3 text-sm font-semibold text-primary-foreground shadow-glow disabled:opacity-50"
                >
                  <Video className="h-4 w-4" />
                  {requestingMedia ? "Requesting access…" : "Allow Camera & Microphone"}
                </button>
                <Link
                  to="/app"
                  className="rounded-xl border border-border px-5 py-3 text-sm font-medium hover:bg-accent"
                >
                  Back to Home
                </Link>
              </div>

              <p className="mt-5 flex items-center justify-center gap-1.5 text-xs text-muted-foreground">
                <ShieldCheck className="h-3.5 w-3.5 text-primary" />
                Strict 18+ adult pool · Instant Next, Block, and Report controls always visible.
              </p>
            </div>
          </Panel>
        ) : (
          <div
            ref={containerRef}
            className="overflow-hidden rounded-3xl border border-border bg-card shadow-2xl"
          >
            {/* Top Status Bar */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border bg-background/50 px-5 py-3">
              <div className="flex items-center gap-2.5 text-sm">
                <span
                  className={`h-2.5 w-2.5 rounded-full ${
                    session?.status === "connected"
                      ? "bg-success"
                      : stage === "searching" || session?.status === "reconnecting"
                        ? "animate-pulse bg-primary"
                        : "bg-muted-foreground"
                  }`}
                />
                <span className="font-medium">
                  {stage === "ready"
                    ? "Camera ready · Tap Start to match"
                    : stage === "searching"
                      ? "Finding an eligible 18+ partner…"
                      : session?.status === "connected"
                        ? `Connected with ${session.peer?.username ?? "Adult member"} · ${formatDuration(elapsedSeconds)}`
                        : session?.status === "reconnecting"
                          ? "Reconnecting video…"
                          : `Connecting to ${session?.peer?.username ?? "partner"}…`}
                </span>
              </div>

              <div className="flex items-center gap-2">
                {session && (
                  <span className={`inline-flex items-center gap-1 text-xs ${qualityColor}`}>
                    <Wifi className="h-3.5 w-3.5" />
                    {quality.level === "unknown"
                      ? "Measuring…"
                      : `${quality.level}${quality.rttMs !== null ? ` (${quality.rttMs}ms)` : ""}`}
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => void toggleFullscreen()}
                  aria-label="Toggle fullscreen"
                  className="rounded-lg border border-border p-1.5 hover:bg-accent"
                >
                  {isFullscreen ? (
                    <Minimize2 className="h-4 w-4" />
                  ) : (
                    <Maximize2 className="h-4 w-4" />
                  )}
                </button>
              </div>
            </div>

            {/* Premium 18+ Partner Preferences Bar */}
            <div className="border-b border-border bg-background/40 px-5 py-2.5 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 font-semibold text-primary">
                  <Filter className="h-3.5 w-3.5" />
                  Premium Video Filters (18+)
                </span>
                {!isRegistered ? (
                  <Link
                    to="/auth"
                    search={{ mode: "signup" }}
                    className="font-semibold text-primary hover:underline"
                  >
                    Log in / Sign up to unlock Premium filters →
                  </Link>
                ) : !user?.isPremium ? (
                  <Link to="/premium" className="font-semibold text-amber-400 hover:underline">
                    Upgrade to Premium (₹{premiumSettings.priceInr}/mo) →
                  </Link>
                ) : null}
              </div>
              <div className="mt-2 grid gap-2 sm:grid-cols-2">
                <label className="flex items-center justify-between gap-2 rounded-lg border border-border bg-card/70 px-2.5 py-1.5">
                  <span className="text-muted-foreground">Preferred partner:</span>
                  <select
                    aria-label="Preferred video partner category"
                    disabled={!canUsePremiumFilters}
                    value={preferredGender}
                    onChange={(e) => setPreferredGender(e.target.value as PreferredMatchGender)}
                    className="bg-transparent font-medium outline-none disabled:opacity-50"
                  >
                    {PREFERRED_MATCH_GENDER_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="flex items-center justify-between gap-2 rounded-lg border border-border bg-card/70 px-2.5 py-1.5">
                  <span className="text-muted-foreground">Preferred age:</span>
                  <select
                    aria-label="Preferred video adult age range"
                    disabled={!canUsePremiumFilters}
                    value={preferredAgeRange}
                    onChange={(e) => setPreferredAgeRange(e.target.value as PreferredAdultAgeRange)}
                    className="bg-transparent font-medium outline-none disabled:opacity-50"
                  >
                    {PREFERRED_ADULT_AGE_RANGES.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            </div>

            {/* Dual Video Stage */}
            <div className="relative grid min-h-[420px] gap-3 bg-background/70 p-4 md:grid-cols-2">
              {/* Remote Video */}
              <div className="relative flex min-h-[260px] items-center justify-center overflow-hidden rounded-2xl border border-border bg-secondary">
                {stage === "connected" && remoteStream ? (
                  <video
                    ref={remoteVideoRef}
                    autoPlay
                    playsInline
                    className={`h-full w-full object-cover ${peerCameraOff ? "opacity-0" : "opacity-100"}`}
                  />
                ) : null}

                {stage === "ready" && (
                  <div className="p-6 text-center">
                    <Video className="mx-auto h-10 w-10 text-primary" />
                    <p className="mt-3 font-display text-lg font-semibold">
                      Ready to meet someone new
                    </p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {availability
                        ? `${availability.waitingCount} waiting · ${availability.activeSessionsCount.toLocaleString()} active 18+ chats`
                        : "18+ verified adults only"}
                    </p>
                    <button
                      type="button"
                      onClick={() => void startMatching()}
                      className="mt-5 inline-flex items-center gap-2 rounded-full bg-gradient-brand px-6 py-3 text-sm font-semibold text-primary-foreground shadow-glow"
                    >
                      <Video className="h-4 w-4" /> Start Video Chat
                    </button>
                  </div>
                )}

                {stage === "searching" && (
                  <div className="p-6 text-center">
                    <Loader2 className="mx-auto h-10 w-10 animate-spin text-primary" />
                    <p className="mt-3 font-display text-lg font-semibold">
                      Connecting to an eligible 18+ adult…
                    </p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      Stay on this screen while we pair you safely.
                    </p>
                    <button
                      type="button"
                      onClick={() => void cancelSearch()}
                      className="mt-4 rounded-xl border border-border px-4 py-2 text-xs font-medium hover:bg-accent"
                    >
                      Cancel search
                    </button>
                  </div>
                )}

                {stage === "connected" && peerCameraOff && (
                  <div className="absolute inset-0 flex flex-col items-center justify-center bg-secondary/95">
                    <VideoOff className="h-8 w-8 text-muted-foreground" />
                    <p className="mt-2 text-xs text-muted-foreground">Partner camera is off</p>
                  </div>
                )}

                {stage === "connected" && session?.peer && (
                  <div className="absolute bottom-3 left-3 flex items-center gap-2 rounded-full bg-background/80 px-3 py-1 text-xs backdrop-blur">
                    <span className="font-medium">{session.peer.username}</span>
                    {session.peer.isPremium && (
                      <span className="inline-flex items-center gap-0.5 rounded-full border border-amber-400/40 bg-amber-400/15 px-1.5 py-0.5 text-[10px] font-semibold text-amber-300">
                        <Crown className="h-2.5 w-2.5" /> PRO
                      </span>
                    )}
                    {peerMuted && <MicOff className="h-3.5 w-3.5 text-destructive" />}
                  </div>
                )}
              </div>

              {/* Local Camera Preview */}
              <div className="relative flex min-h-[260px] items-center justify-center overflow-hidden rounded-2xl border border-border bg-secondary">
                <video
                  ref={localVideoRef}
                  autoPlay
                  playsInline
                  muted
                  className={`h-full w-full -scale-x-100 object-cover ${cameraOff ? "opacity-0" : "opacity-100"}`}
                />
                {cameraOff && (
                  <div className="absolute inset-0 flex flex-col items-center justify-center bg-secondary/95">
                    <VideoOff className="h-8 w-8 text-muted-foreground" />
                    <p className="mt-2 text-xs text-muted-foreground">Your camera is off</p>
                  </div>
                )}
                <div className="absolute bottom-3 left-3 flex items-center gap-2 rounded-full bg-background/80 px-3 py-1 text-xs backdrop-blur">
                  <span>You ({user?.username})</span>
                  {muted && <MicOff className="h-3.5 w-3.5 text-destructive" />}
                </div>
              </div>
            </div>

            {/* Bottom Controls */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border bg-background/60 px-5 py-4">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={toggleMute}
                  className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-medium ${
                    muted
                      ? "border-destructive/50 bg-destructive/15 text-destructive"
                      : "border-border hover:bg-accent"
                  }`}
                >
                  {muted ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
                  {muted ? "Unmute" : "Mute"}
                </button>

                <button
                  type="button"
                  onClick={toggleCamera}
                  className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-medium ${
                    cameraOff
                      ? "border-destructive/50 bg-destructive/15 text-destructive"
                      : "border-border hover:bg-accent"
                  }`}
                >
                  {cameraOff ? <VideoOff className="h-4 w-4" /> : <Video className="h-4 w-4" />}
                  {cameraOff ? "Camera on" : "Camera off"}
                </button>

                {canSwitchCamera && (
                  <button
                    type="button"
                    onClick={() => void switchCamera()}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-border px-3.5 py-2 text-xs font-medium hover:bg-accent"
                  >
                    <RefreshCw className="h-4 w-4" /> Switch camera
                  </button>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {stage === "connected" && session?.peer && (
                  <>
                    <button
                      type="button"
                      onClick={() => setReportOpen((v) => !v)}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-chart-4/50 px-3.5 py-2 text-xs font-medium text-chart-4 hover:bg-chart-4/15"
                    >
                      <Flag className="h-4 w-4" /> Report
                    </button>
                    <button
                      type="button"
                      onClick={() => void blockCurrentPartner()}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-destructive/50 px-3.5 py-2 text-xs font-medium text-destructive hover:bg-destructive/15"
                    >
                      <Ban className="h-4 w-4" /> Block
                    </button>
                    <button
                      type="button"
                      onClick={() => void nextUser()}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-brand px-4 py-2 text-xs font-semibold text-primary-foreground shadow-glow"
                    >
                      <SkipForward className="h-4 w-4" /> Next user
                    </button>
                    <button
                      type="button"
                      onClick={() => void disconnectSession()}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-destructive px-4 py-2 text-xs font-semibold text-white hover:opacity-90"
                    >
                      <PhoneOff className="h-4 w-4" /> Disconnect
                    </button>
                  </>
                )}

                {stage === "ready" && (
                  <button
                    type="button"
                    onClick={() => void turnOffDevicesAndReset()}
                    className="rounded-xl border border-border px-3.5 py-2 text-xs text-muted-foreground hover:bg-accent"
                  >
                    Turn off camera
                  </button>
                )}
              </div>
            </div>

            {/* Inline Report Form */}
            {reportOpen && session?.peer && (
              <form
                onSubmit={(e) => void submitReport(e)}
                className="space-y-3 border-t border-border bg-background/80 p-5 text-sm"
              >
                <div className="flex items-center justify-between">
                  <p className="font-semibold">Report {session.peer.username}</p>
                  <button
                    type="button"
                    onClick={() => setReportOpen(false)}
                    className="text-xs text-muted-foreground hover:underline"
                  >
                    Cancel
                  </button>
                </div>
                <div className="grid gap-3 md:grid-cols-2">
                  <label className="block text-xs">
                    Reason
                    <select
                      value={reportReason}
                      onChange={(e) => setReportReason(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-input bg-background px-3 py-2 text-sm"
                    >
                      <option>Inappropriate video or behavior</option>
                      <option>Harassment or abuse</option>
                      <option>Suspected underage user</option>
                      <option>Spam or unwanted links</option>
                    </select>
                  </label>
                  <label className="block text-xs">
                    Details (optional)
                    <input
                      value={reportDetails}
                      onChange={(e) => setReportDetails(e.target.value)}
                      placeholder="Brief context for moderators"
                      className="mt-1 w-full rounded-lg border border-input bg-background px-3 py-2 text-sm"
                    />
                  </label>
                </div>
                <button
                  type="submit"
                  className="rounded-lg bg-destructive px-4 py-2 text-xs font-semibold text-white"
                >
                  Submit report & disconnect
                </button>
              </form>
            )}
          </div>
        )}
      </div>
    </AppShell>
  );
}
