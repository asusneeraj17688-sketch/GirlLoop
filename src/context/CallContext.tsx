import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { toast } from "sonner";
import { ApiRequestError, apiRequest, getMemoryBearerToken } from "@/lib/api-client";
import type {
  CallSession,
  CallSignalPayload,
  CallType,
  IceConfigResponse,
  PublicUserSummary,
} from "@/lib/types";
import { useAuth } from "./AuthContext";

export type MediaPermissionState = "unknown" | "prompt" | "granted" | "denied" | "unavailable";

export type ConnectionQuality = {
  level: "good" | "fair" | "poor" | "unknown";
  rttMs: number | null;
  packetLossPct: number | null;
};

type CallContextValue = {
  activeCall: CallSession | null;
  incomingCall: { call: CallSession; caller: PublicUserSummary } | null;
  localStream: MediaStream | null;
  remoteStream: MediaStream | null;
  muted: boolean;
  cameraOff: boolean;
  peerMuted: boolean;
  peerCameraOff: boolean;
  minimized: boolean;
  elapsedSeconds: number;
  micPermission: MediaPermissionState;
  cameraPermission: MediaPermissionState;
  connectionQuality: ConnectionQuality;
  canSwitchCamera: boolean;
  audioOutputs: MediaDeviceInfo[];
  selectedAudioOutputId: string;
  supportsAudioOutputSelect: boolean;
  supportsPiP: boolean;
  callError: string | null;
  startCall: (peer: PublicUserSummary, callType: CallType) => Promise<void>;
  acceptIncomingCall: () => Promise<void>;
  declineIncomingCall: () => Promise<void>;
  endCall: () => Promise<void>;
  toggleMute: () => void;
  toggleCamera: () => void;
  switchCamera: () => Promise<void>;
  setAudioOutput: (deviceId: string) => void;
  toggleMinimized: () => void;
  clearCallError: () => void;
  registerRemoteAudioElement: (el: HTMLAudioElement | null) => void;
  registerRemoteVideoElement: (el: HTMLVideoElement | null) => void;
};

const CallContext = createContext<CallContextValue | null>(null);

function playRingTone(mode: "incoming" | "outgoing"): () => void {
  if (typeof window === "undefined") return () => {};
  let stopped = false;
  let ctx: AudioContext | null = null;
  let timer: ReturnType<typeof setInterval> | null = null;

  const pulse = () => {
    if (stopped) return;
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      if (!ctx) ctx = new AudioCtx();
      if (ctx.state === "suspended") void ctx.resume();

      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(mode === "incoming" ? 523.25 : 440, now);
      if (mode === "incoming") {
        osc.frequency.setValueAtTime(659.25, now + 0.16);
      }
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.exponentialRampToValueAtTime(0.05, now + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.35);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.38);
    } catch {
      // Autoplay blocked or AudioContext unavailable — fail silently
    }
  };

  pulse();
  timer = setInterval(pulse, mode === "incoming" ? 2000 : 2600);

  return () => {
    stopped = true;
    if (timer) clearInterval(timer);
    if (ctx) void ctx.close().catch(() => {});
  };
}

function describeMediaError(err: unknown, callType: CallType): string {
  const name = err instanceof DOMException ? err.name : "";
  if (name === "NotAllowedError" || name === "PermissionDeniedError") {
    return callType === "video"
      ? "Camera and microphone permissions are required for video calls. Allow access in your browser settings and try again."
      : "Microphone permission is required for audio calls. Allow microphone access in your browser settings and try again.";
  }
  if (name === "NotFoundError" || name === "DevicesNotFoundError") {
    return callType === "video"
      ? "No camera or microphone was detected on this device."
      : "No microphone was detected on this device.";
  }
  if (name === "NotReadableError" || name === "TrackStartError") {
    return "Your microphone or camera is currently in use by another app.";
  }
  return "Unable to access your microphone or camera.";
}

export function CallProvider({ children }: { children: ReactNode }) {
  const { user, callingSettings, subscribeRealtime } = useAuth();

  const [activeCall, setActiveCall] = useState<CallSession | null>(null);
  const [incomingCall, setIncomingCall] = useState<{
    call: CallSession;
    caller: PublicUserSummary;
  } | null>(null);

  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [remoteStream, setRemoteStream] = useState<MediaStream | null>(null);

  const [muted, setMuted] = useState(false);
  const [cameraOff, setCameraOff] = useState(false);
  const [peerMuted, setPeerMuted] = useState(false);
  const [peerCameraOff, setPeerCameraOff] = useState(false);
  const [minimized, setMinimized] = useState(false);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [callError, setCallError] = useState<string | null>(null);

  const [micPermission, setMicPermission] = useState<MediaPermissionState>("unknown");
  const [cameraPermission, setCameraPermission] = useState<MediaPermissionState>("unknown");
  const [connectionQuality, setConnectionQuality] = useState<ConnectionQuality>({
    level: "unknown",
    rttMs: null,
    packetLossPct: null,
  });

  const [videoInputs, setVideoInputs] = useState<MediaDeviceInfo[]>([]);
  const [activeVideoDeviceIdx, setActiveVideoDeviceIdx] = useState(0);
  const [facingMode, setFacingMode] = useState<"user" | "environment">("user");
  const [audioOutputs, setAudioOutputs] = useState<MediaDeviceInfo[]>([]);
  const [selectedAudioOutputId, setSelectedAudioOutputId] = useState("");

  const pcRef = useRef<RTCPeerConnection | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const remoteStreamRef = useRef<MediaStream | null>(null);
  const activeCallRef = useRef<CallSession | null>(null);
  const pendingCandidatesRef = useRef<RTCIceCandidateInit[]>([]);
  const offerSentRef = useRef(false);
  const stopRingtoneRef = useRef<(() => void) | null>(null);
  const reconnectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const remoteAudioElRef = useRef<HTMLAudioElement | null>(null);
  const remoteVideoElRef = useRef<HTMLVideoElement | null>(null);

  activeCallRef.current = activeCall;

  const supportsAudioOutputSelect =
    typeof HTMLMediaElement !== "undefined" && "setSinkId" in HTMLMediaElement.prototype;

  const supportsPiP = typeof document !== "undefined" && Boolean(document.pictureInPictureEnabled);

  const refreshPermissionIndicators = useCallback(async () => {
    if (typeof navigator === "undefined") return;
    if (!navigator.mediaDevices?.getUserMedia) {
      setMicPermission("unavailable");
      setCameraPermission("unavailable");
      return;
    }

    if (navigator.permissions?.query) {
      try {
        const mic = await navigator.permissions.query({ name: "microphone" as PermissionName });
        setMicPermission(mic.state as MediaPermissionState);
        mic.onchange = () => setMicPermission(mic.state as MediaPermissionState);
      } catch {
        // Not all browsers support querying microphone permission
      }
      try {
        const cam = await navigator.permissions.query({ name: "camera" as PermissionName });
        setCameraPermission(cam.state as MediaPermissionState);
        cam.onchange = () => setCameraPermission(cam.state as MediaPermissionState);
      } catch {
        // ignore
      }
    }

    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      setVideoInputs(devices.filter((d) => d.kind === "videoinput"));
      setAudioOutputs(devices.filter((d) => d.kind === "audiooutput"));
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    const canUseCalls = Boolean(
      user?.id && (user.ageVerified || (user.ageGroup === "teen" && user.ageDeclarationAt)),
    );
    if (user?.id && !canUseCalls) return;
    void refreshPermissionIndicators();
  }, [
    refreshPermissionIndicators,
    user?.id,
    user?.ageVerified,
    user?.ageGroup,
    user?.ageDeclarationAt,
  ]);

  const stopRingtone = useCallback(() => {
    if (stopRingtoneRef.current) {
      stopRingtoneRef.current();
      stopRingtoneRef.current = null;
    }
  }, []);

  const cleanupMediaAndPeer = useCallback(() => {
    stopRingtone();
    if (reconnectTimerRef.current) {
      clearTimeout(reconnectTimerRef.current);
      reconnectTimerRef.current = null;
    }

    if (localStreamRef.current) {
      for (const track of localStreamRef.current.getTracks()) {
        track.stop();
      }
      localStreamRef.current = null;
      setLocalStream(null);
    }

    if (remoteStreamRef.current) {
      for (const track of remoteStreamRef.current.getTracks()) {
        track.stop();
      }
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
    setMuted(false);
    setCameraOff(false);
    setPeerMuted(false);
    setPeerCameraOff(false);
    setMinimized(false);
    setElapsedSeconds(0);
    setConnectionQuality({ level: "unknown", rttMs: null, packetLossPct: null });
  }, [stopRingtone]);

  const sendSignal = useCallback(
    async (
      callId: string,
      signalType: CallSignalPayload["signalType"],
      payload: Record<string, unknown>,
    ) => {
      await apiRequest(`/api/calls/${encodeURIComponent(callId)}/signal`, {
        method: "POST",
        body: JSON.stringify({ signalType, payload }),
      });
    },
    [],
  );

  const createPeerConnection = useCallback(
    async (callId: string, stream: MediaStream, isCaller: boolean) => {
      const iceConfig = await apiRequest<IceConfigResponse>("/api/calls/ice-config", {
        method: "POST",
      });

      const pc = new RTCPeerConnection({
        iceServers: iceConfig.iceServers,
        iceCandidatePoolSize: 4,
      });

      const incomingStream = new MediaStream();
      remoteStreamRef.current = incomingStream;
      setRemoteStream(incomingStream);

      for (const track of stream.getTracks()) {
        pc.addTrack(track, stream);
      }

      pc.ontrack = (event) => {
        if (event.streams[0]) {
          for (const t of event.streams[0].getTracks()) {
            if (!incomingStream.getTracks().some((existing) => existing.id === t.id)) {
              incomingStream.addTrack(t);
            }
          }
        } else {
          incomingStream.addTrack(event.track);
        }
        // Trigger React re-render with updated MediaStream clone reference
        setRemoteStream(new MediaStream(incomingStream.getTracks()));
      };

      pc.onicecandidate = (event) => {
        if (event.candidate) {
          void sendSignal(callId, "ice-candidate", {
            candidate: event.candidate.toJSON(),
          }).catch(() => {});
        }
      };

      const triggerIceRestart = async () => {
        if (!pcRef.current || pcRef.current !== pc) return;
        const current = activeCallRef.current;
        if (!current || current.id !== callId) return;
        try {
          await apiRequest(`/api/calls/${encodeURIComponent(callId)}/reconnecting`, {
            method: "POST",
          }).catch(() => {});
          if (isCaller) {
            pc.restartIce();
            const offer = await pc.createOffer({ iceRestart: true });
            await pc.setLocalDescription(offer);
            await sendSignal(callId, "renegotiate", {
              sdp: pc.localDescription?.toJSON(),
            });
          }
        } catch {
          // ignore if call already ended
        }
      };

      pc.oniceconnectionstatechange = () => {
        const state = pc.iceConnectionState;
        if (state === "connected" || state === "completed") {
          if (reconnectTimerRef.current) {
            clearTimeout(reconnectTimerRef.current);
            reconnectTimerRef.current = null;
          }
          void apiRequest(`/api/calls/${encodeURIComponent(callId)}/connected`, {
            method: "POST",
          }).catch(() => {});
        } else if (state === "disconnected") {
          if (!reconnectTimerRef.current) {
            reconnectTimerRef.current = setTimeout(() => {
              reconnectTimerRef.current = null;
              void triggerIceRestart();
            }, 2500);
          }
        } else if (state === "failed") {
          void triggerIceRestart();
        }
      };

      pc.onconnectionstatechange = () => {
        if (pc.connectionState === "connected") {
          void apiRequest(`/api/calls/${encodeURIComponent(callId)}/connected`, {
            method: "POST",
          }).catch(() => {});
        } else if (pc.connectionState === "failed") {
          setCallError("Connection lost due to network interruption.");
        }
      };

      pcRef.current = pc;
      return pc;
    },
    [sendSignal],
  );

  const flushPendingCandidates = useCallback(async (pc: RTCPeerConnection) => {
    const queue = pendingCandidatesRef.current;
    pendingCandidatesRef.current = [];
    for (const c of queue) {
      try {
        await pc.addIceCandidate(new RTCIceCandidate(c));
      } catch {
        // ignore stale ICE candidate
      }
    }
  }, []);

  const acquireMedia = useCallback(
    async (callType: CallType): Promise<MediaStream> => {
      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error("This browser does not support WebRTC media devices.");
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
          },
          video:
            callType === "video"
              ? {
                  facingMode: { ideal: facingMode },
                  width: { ideal: 1280 },
                  height: { ideal: 720 },
                }
              : false,
        });
        setMicPermission("granted");
        if (callType === "video") setCameraPermission("granted");
        localStreamRef.current = stream;
        setLocalStream(stream);
        void refreshPermissionIndicators();
        return stream;
      } catch (err) {
        const msg = describeMediaError(err, callType);
        const name = err instanceof DOMException ? err.name : "";
        if (name === "NotAllowedError" || name === "PermissionDeniedError") {
          setMicPermission("denied");
          if (callType === "video") setCameraPermission("denied");
        }
        throw new Error(msg);
      }
    },
    [facingMode, refreshPermissionIndicators],
  );

  const startCall = useCallback(
    async (peer: PublicUserSummary, callType: CallType) => {
      if (!user) return;
      setCallError(null);

      if (callType === "audio" && !callingSettings.audioCallingEnabled) {
        toast.error("Audio calling is currently disabled by an admin.");
        return;
      }
      if (callType === "video" && !callingSettings.videoCallingEnabled) {
        toast.error("Video calling is currently disabled by an admin.");
        return;
      }
      if (activeCallRef.current) {
        toast.error("You are already in a call.");
        return;
      }

      let stream: MediaStream;
      try {
        stream = await acquireMedia(callType);
      } catch (err) {
        const message = err instanceof Error ? err.message : "Could not access microphone/camera.";
        setCallError(message);
        toast.error(message);
        return;
      }

      try {
        const res = await apiRequest<{ call: CallSession }>("/api/calls/start", {
          method: "POST",
          body: JSON.stringify({ calleeId: peer.id, callType }),
        });

        setActiveCall(res.call);
        offerSentRef.current = false;
        await createPeerConnection(res.call.id, stream, true);
        stopRingtone();
        stopRingtoneRef.current = playRingTone("outgoing");
      } catch (err) {
        cleanupMediaAndPeer();
        const message =
          err instanceof ApiRequestError ? err.message : "Failed to start call. Please try again.";
        setCallError(message);
        toast.error(message);
      }
    },
    [
      acquireMedia,
      callingSettings.audioCallingEnabled,
      callingSettings.videoCallingEnabled,
      cleanupMediaAndPeer,
      createPeerConnection,
      stopRingtone,
      user,
    ],
  );

  const acceptIncomingCall = useCallback(async () => {
    if (!incomingCall) return;
    const { call } = incomingCall;
    setCallError(null);
    stopRingtone();

    let stream: MediaStream;
    try {
      stream = await acquireMedia(call.callType);
    } catch (err) {
      const message = err instanceof Error ? err.message : "Permission denied.";
      setCallError(message);
      toast.error(message);
      return;
    }

    try {
      await createPeerConnection(call.id, stream, false);
      const res = await apiRequest<{ call: CallSession }>(
        `/api/calls/${encodeURIComponent(call.id)}/accept`,
        { method: "POST" },
      );
      setIncomingCall(null);
      setActiveCall(res.call);
    } catch (err) {
      cleanupMediaAndPeer();
      setIncomingCall(null);
      const message = err instanceof ApiRequestError ? err.message : "Could not accept call.";
      toast.error(message);
    }
  }, [acquireMedia, cleanupMediaAndPeer, createPeerConnection, incomingCall, stopRingtone]);

  const declineIncomingCall = useCallback(async () => {
    if (!incomingCall) return;
    const callId = incomingCall.call.id;
    stopRingtone();
    setIncomingCall(null);
    await apiRequest(`/api/calls/${encodeURIComponent(callId)}/decline`, {
      method: "POST",
    }).catch(() => {});
  }, [incomingCall, stopRingtone]);

  const endCall = useCallback(async () => {
    const current = activeCallRef.current;
    cleanupMediaAndPeer();
    setActiveCall(null);
    setCallError(null);
    if (current) {
      await apiRequest(`/api/calls/${encodeURIComponent(current.id)}/end`, {
        method: "POST",
        body: JSON.stringify({ reason: "hangup" }),
      }).catch(() => {});
    }
  }, [cleanupMediaAndPeer]);

  // Listen to real-time call events (incoming, state sync, SDP/ICE signals)
  useEffect(() => {
    if (!user?.id) return;

    return subscribeRealtime((event) => {
      if (event.type === "call:incoming") {
        // Ignore if already in an active call (server handles busy, safeguard client too)
        if (activeCallRef.current) return;
        setIncomingCall({ call: event.call, caller: event.caller });
        stopRingtone();
        stopRingtoneRef.current = playRingTone("incoming");
        void apiRequest(`/api/calls/${encodeURIComponent(event.call.id)}/ringing`, {
          method: "POST",
        }).catch(() => {});
      }

      if (event.type === "call:state") {
        const updated = event.call;
        setIncomingCall((prev) => {
          if (!prev || prev.call.id !== updated.id) return prev;
          if (["ended", "missed", "declined", "failed", "busy"].includes(updated.status)) {
            stopRingtone();
            if (updated.status === "missed") {
              toast.info(`Missed ${updated.callType} call from ${prev.caller.username}`);
            }
            return null;
          }
          return { ...prev, call: updated };
        });

        setActiveCall((prev) => {
          if (!prev || prev.id !== updated.id) return prev;
          if (["ended", "missed", "declined", "failed", "busy"].includes(updated.status)) {
            stopRingtone();
            if (updated.status === "declined") {
              toast.info(`${updated.peer?.username ?? "Friend"} declined the call.`);
            } else if (updated.status === "missed") {
              toast.info("No answer — call timed out.");
            } else if (
              updated.endReason === "admin_restricted" ||
              updated.endReason === "moderation_action"
            ) {
              toast.error("Call ended due to moderation restrictions.");
            } else if (updated.endReason === "user_blocked") {
              toast.info("Call ended.");
            }
            cleanupMediaAndPeer();
            return null;
          }
          if (updated.status === "connected" || updated.status === "connecting") {
            stopRingtone();
          }
          return updated;
        });

        // Caller initiates SDP offer once callee accepts (state -> connecting)
        if (
          updated.callerId === user.id &&
          updated.status === "connecting" &&
          !offerSentRef.current &&
          pcRef.current
        ) {
          offerSentRef.current = true;
          const pc = pcRef.current;
          void (async () => {
            try {
              const offer = await pc.createOffer();
              await pc.setLocalDescription(offer);
              await sendSignal(updated.id, "offer", {
                sdp: pc.localDescription?.toJSON(),
              });
            } catch {
              setCallError("Failed to negotiate call connection.");
            }
          })();
        }
      }

      if (event.type === "call:signal") {
        const { callId, signalType, payload } = event.signal;
        const pc = pcRef.current;

        if (signalType === "media-state") {
          if (typeof payload["muted"] === "boolean") setPeerMuted(payload["muted"]);
          if (typeof payload["cameraOff"] === "boolean") setPeerCameraOff(payload["cameraOff"]);
          return;
        }

        if (!pc || activeCallRef.current?.id !== callId) return;

        void (async () => {
          try {
            if (signalType === "offer" || signalType === "renegotiate") {
              const sdp = payload["sdp"] as RTCSessionDescriptionInit | undefined;
              if (!sdp) return;
              await pc.setRemoteDescription(new RTCSessionDescription(sdp));
              await flushPendingCandidates(pc);
              const answer = await pc.createAnswer();
              await pc.setLocalDescription(answer);
              await sendSignal(callId, "answer", {
                sdp: pc.localDescription?.toJSON(),
              });
            } else if (signalType === "answer") {
              const sdp = payload["sdp"] as RTCSessionDescriptionInit | undefined;
              if (!sdp) return;
              await pc.setRemoteDescription(new RTCSessionDescription(sdp));
              await flushPendingCandidates(pc);
            } else if (signalType === "ice-candidate") {
              const candidate = payload["candidate"] as RTCIceCandidateInit | undefined;
              if (!candidate) return;
              if (pc.remoteDescription) {
                await pc.addIceCandidate(new RTCIceCandidate(candidate));
              } else {
                pendingCandidatesRef.current.push(candidate);
              }
            }
          } catch {
            // ignore out-of-order signaling errors
          }
        })();
      }
    });
  }, [
    cleanupMediaAndPeer,
    flushPendingCandidates,
    sendSignal,
    stopRingtone,
    subscribeRealtime,
    user?.id,
  ]);

  // Live call duration timer
  useEffect(() => {
    if (!activeCall || activeCall.status !== "connected") {
      if (!activeCall) setElapsedSeconds(0);
      return;
    }
    const baseMs = activeCall.answeredAt ? new Date(activeCall.answeredAt).getTime() : Date.now();
    const tick = () => {
      setElapsedSeconds(Math.max(0, Math.floor((Date.now() - baseMs) / 1000)));
    };
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [activeCall]);

  // Active call heartbeat + real WebRTC getStats() connection quality polling
  useEffect(() => {
    if (!activeCall) return;

    const hbTimer = setInterval(() => {
      void apiRequest(`/api/calls/${encodeURIComponent(activeCall.id)}/heartbeat`, {
        method: "POST",
      }).catch(() => {});
    }, 12000);

    const statsTimer = setInterval(() => {
      const pc = pcRef.current;
      if (!pc || pc.connectionState !== "connected") return;
      void pc
        .getStats()
        .then((reports) => {
          let rttMs: number | null = null;
          let packetsLost = 0;
          let packetsReceived = 0;

          reports.forEach((stat) => {
            if (stat.type === "candidate-pair" && stat.state === "succeeded") {
              const pair = stat as RTCIceCandidatePairStats;
              if (typeof pair.currentRoundTripTime === "number") {
                rttMs = Math.round(pair.currentRoundTripTime * 1000);
              }
            }
            if (stat.type === "inbound-rtp") {
              const inbound = stat as RTCInboundRtpStreamStats;
              packetsLost += inbound.packetsLost ?? 0;
              packetsReceived += inbound.packetsReceived ?? 0;
            }
          });

          const totalPackets = packetsLost + packetsReceived;
          const packetLossPct =
            totalPackets > 0 ? Math.round((packetsLost / totalPackets) * 1000) / 10 : 0;

          let level: ConnectionQuality["level"] = "good";
          if ((rttMs !== null && rttMs > 320) || packetLossPct > 5) {
            level = "poor";
          } else if ((rttMs !== null && rttMs > 150) || packetLossPct > 1.5) {
            level = "fair";
          }

          setConnectionQuality({ level, rttMs, packetLossPct });
        })
        .catch(() => {});
    }, 2000);

    return () => {
      clearInterval(hbTimer);
      clearInterval(statsTimer);
    };
  }, [activeCall]);

  // Network online/offline handling
  useEffect(() => {
    if (typeof window === "undefined") return;
    const onOffline = () => {
      if (activeCallRef.current) {
        setCallError("You appear offline. Attempting to reconnect…");
      }
    };
    const onOnline = () => {
      const current = activeCallRef.current;
      if (current && pcRef.current && current.callerId === user?.id) {
        setCallError(null);
        pcRef.current.restartIce();
        void pcRef.current
          .createOffer({ iceRestart: true })
          .then((offer) => pcRef.current?.setLocalDescription(offer).then(() => offer))
          .then((offer) => {
            if (offer) {
              return sendSignal(current.id, "renegotiate", { sdp: offer });
            }
            return undefined;
          })
          .catch(() => {});
      }
    };
    window.addEventListener("offline", onOffline);
    window.addEventListener("online", onOnline);
    return () => {
      window.removeEventListener("offline", onOffline);
      window.removeEventListener("online", onOnline);
    };
  }, [sendSignal, user?.id]);

  // Cleanup active call gracefully if user closes browser tab
  useEffect(() => {
    if (typeof window === "undefined") return;
    const onUnload = () => {
      const current = activeCallRef.current;
      if (!current) return;
      const token = getMemoryBearerToken();
      const headers: Record<string, string> = {
        "Content-Type": "application/json",
        "X-Requested-With": "GirlLoop",
      };
      if (token) headers["Authorization"] = `Bearer ${token}`;
      void fetch(`/api/calls/${encodeURIComponent(current.id)}/end`, {
        method: "POST",
        headers,
        body: JSON.stringify({ reason: "tab_closed" }),
        credentials: "include",
        keepalive: true,
      }).catch(() => {});
    };
    window.addEventListener("beforeunload", onUnload);
    return () => window.removeEventListener("beforeunload", onUnload);
  }, []);

  const toggleMute = useCallback(() => {
    const stream = localStreamRef.current;
    if (!stream) return;
    const nextMuted = !muted;
    for (const track of stream.getAudioTracks()) {
      track.enabled = !nextMuted;
    }
    setMuted(nextMuted);
    if (activeCallRef.current) {
      void sendSignal(activeCallRef.current.id, "media-state", {
        muted: nextMuted,
      }).catch(() => {});
    }
  }, [muted, sendSignal]);

  const toggleCamera = useCallback(() => {
    const stream = localStreamRef.current;
    if (!stream) return;
    const nextOff = !cameraOff;
    for (const track of stream.getVideoTracks()) {
      track.enabled = !nextOff;
    }
    setCameraOff(nextOff);
    if (activeCallRef.current) {
      void sendSignal(activeCallRef.current.id, "media-state", {
        cameraOff: nextOff,
      }).catch(() => {});
    }
  }, [cameraOff, sendSignal]);

  const switchCamera = useCallback(async () => {
    const stream = localStreamRef.current;
    const pc = pcRef.current;
    if (!stream || !pc || !navigator.mediaDevices?.getUserMedia) return;

    try {
      let newStream: MediaStream;
      if (videoInputs.length > 1) {
        const nextIdx = (activeVideoDeviceIdx + 1) % videoInputs.length;
        const device = videoInputs[nextIdx];
        newStream = await navigator.mediaDevices.getUserMedia({
          video: device ? { deviceId: { exact: device.deviceId } } : true,
        });
        setActiveVideoDeviceIdx(nextIdx);
      } else {
        const nextMode = facingMode === "user" ? "environment" : "user";
        newStream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: nextMode } },
        });
        setFacingMode(nextMode);
      }

      const newVideoTrack = newStream.getVideoTracks()[0];
      if (!newVideoTrack) return;
      newVideoTrack.enabled = !cameraOff;

      const sender = pc.getSenders().find((s) => s.track?.kind === "video");
      if (sender) {
        await sender.replaceTrack(newVideoTrack);
      }

      for (const oldTrack of stream.getVideoTracks()) {
        stream.removeTrack(oldTrack);
        oldTrack.stop();
      }
      stream.addTrack(newVideoTrack);
      setLocalStream(new MediaStream(stream.getTracks()));
    } catch {
      toast.error("Unable to switch camera on this device.");
    }
  }, [activeVideoDeviceIdx, cameraOff, facingMode, videoInputs]);

  const applySinkId = useCallback((el: HTMLMediaElement | null, sinkId: string) => {
    if (!el || !sinkId) return;
    const mediaEl = el as HTMLMediaElement & { setSinkId?: (id: string) => Promise<void> };
    if (typeof mediaEl.setSinkId === "function") {
      void mediaEl.setSinkId(sinkId).catch(() => {});
    }
  }, []);

  const setAudioOutput = useCallback(
    (deviceId: string) => {
      setSelectedAudioOutputId(deviceId);
      applySinkId(remoteAudioElRef.current, deviceId);
      applySinkId(remoteVideoElRef.current, deviceId);
    },
    [applySinkId],
  );

  const registerRemoteAudioElement = useCallback(
    (el: HTMLAudioElement | null) => {
      remoteAudioElRef.current = el;
      if (el && selectedAudioOutputId) applySinkId(el, selectedAudioOutputId);
    },
    [applySinkId, selectedAudioOutputId],
  );

  const registerRemoteVideoElement = useCallback(
    (el: HTMLVideoElement | null) => {
      remoteVideoElRef.current = el;
      if (el && selectedAudioOutputId) applySinkId(el, selectedAudioOutputId);
    },
    [applySinkId, selectedAudioOutputId],
  );

  const canSwitchCamera =
    videoInputs.length > 1 ||
    (typeof navigator !== "undefined" && /Mobi|Android|iPhone|iPad/i.test(navigator.userAgent));

  return (
    <CallContext.Provider
      value={{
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
        startCall,
        acceptIncomingCall,
        declineIncomingCall,
        endCall,
        toggleMute,
        toggleCamera,
        switchCamera,
        setAudioOutput,
        toggleMinimized: () => setMinimized((m) => !m),
        clearCallError: () => setCallError(null),
        registerRemoteAudioElement,
        registerRemoteVideoElement,
      }}
    >
      {children}
    </CallContext.Provider>
  );
}

export function useCall() {
  const ctx = useContext(CallContext);
  if (!ctx) throw new Error("useCall must be used inside CallProvider");
  return ctx;
}

[executed on device: Neeraj-PC (219657e7-5196-4486-98c9-ee60c1241523)]