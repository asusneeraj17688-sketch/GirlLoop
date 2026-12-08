import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import {
  Camera,
  Check,
  Crown,
  Eye,
  Globe,
  Lock,
  LogOut,
  Shield,
  Sparkles,
  UsersRound,
} from "lucide-react";
import { toast } from "sonner";
import { Logo } from "@/components/gl/Logo";
import { useAuth } from "@/context/AuthContext";
import { ApiRequestError, apiRequest } from "@/lib/api-client";
import {
  formatProfileIdentityBadge,
  GENDER_CATEGORIES,
  INTERESTS,
  LANGUAGE_OPTIONS,
  PROFILE_IDENTITY_OPTIONS,
  PROFILE_THEMES,
} from "@/lib/demo-data";
import type {
  AgeGroup,
  CommunityGroup,
  GenderCategory,
  ProfileIdentity,
  ProfileTheme,
} from "@/lib/types";
import { pageHead } from "@/lib/seo";

export const Route = createFileRoute("/profile")({
  head: () =>
    pageHead(
      "Set up your profile",
      "Choose your name, category, voluntary identity, photo, bio, languages, themes, and optional interests.",
    ),
  component: Profile,
});

const MAX_PROFILE_PHOTO_BYTES = 5 * 1024;
const MAX_PROFILE_PHOTO_SOURCE_BYTES = 12 * 1024 * 1024;

async function compressProfilePhoto(file: File): Promise<string> {
  if (!["image/png", "image/jpeg", "image/webp"].includes(file.type)) {
    throw new Error("Choose a PNG, JPEG or WebP image.");
  }
  if (file.size > MAX_PROFILE_PHOTO_SOURCE_BYTES) {
    throw new Error("Choose an image smaller than 12 MB so it can be compressed safely.");
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const image = await new Promise<HTMLImageElement>((resolve, reject) => {
      const element = new Image();
      element.onload = () => resolve(element);
      element.onerror = () => reject(new Error("The selected image could not be opened."));
      element.src = objectUrl;
    });

    const sourceWidth = Math.max(1, image.naturalWidth);
    const sourceHeight = Math.max(1, image.naturalHeight);
    const initialScale = Math.min(1, 320 / Math.max(sourceWidth, sourceHeight));
    let width = Math.max(1, Math.round(sourceWidth * initialScale));
    let height = Math.max(1, Math.round(sourceHeight * initialScale));
    let quality = 0.82;
    const canvas = document.createElement("canvas");

    for (let attempt = 0; attempt < 36; attempt += 1) {
      canvas.width = width;
      canvas.height = height;
      const context = canvas.getContext("2d");
      if (!context) throw new Error("Image compression is unavailable in this browser.");
      context.fillStyle = "#ffffff";
      context.fillRect(0, 0, width, height);
      context.drawImage(image, 0, 0, width, height);

      const blob = await new Promise<Blob>((resolve, reject) => {
        canvas.toBlob(
          (result) =>
            result
              ? resolve(result)
              : reject(new Error("The selected image could not be compressed.")),
          "image/jpeg",
          quality,
        );
      });

      if (blob.size <= MAX_PROFILE_PHOTO_BYTES) {
        return await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () =>
            typeof reader.result === "string"
              ? resolve(reader.result)
              : reject(new Error("The compressed image could not be read."));
          reader.onerror = () => reject(new Error("The compressed image could not be read."));
          reader.readAsDataURL(blob);
        });
      }

      if (quality > 0.28) {
        quality = Math.max(0.28, quality - 0.12);
      } else {
        const nextWidth = Math.max(48, Math.round(width * 0.82));
        const nextHeight = Math.max(48, Math.round(height * 0.82));
        if (nextWidth === width && nextHeight === height) break;
        width = nextWidth;
        height = nextHeight;
        quality = 0.72;
      }
    }

    throw new Error("This image cannot be reduced below 5 KB. Try a simpler photo.");
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

function Profile() {
  const navigate = useNavigate();
  const { user, premiumSettings, updateProfile, logoutAllSessions } = useAuth();

  const [username, setUsername] = useState(user?.username ?? "");
  const [bio, setBio] = useState(user?.bio ?? "");
  const [avatarUrl, setAvatarUrl] = useState<string | null>(user?.avatarUrl ?? null);
  const [age, setAge] = useState<AgeGroup | "">(user?.ageGroup ?? "");
  const [gender, setGender] = useState<GenderCategory | "">(user?.gender ?? "");
  const [profileIdentity, setProfileIdentity] = useState<ProfileIdentity | null>(
    user?.profileIdentity ?? null,
  );
  const [profileIdentityCustom, setProfileIdentityCustom] = useState(
    user?.profileIdentityCustom ?? "",
  );
  const [showIdentityOnProfile, setShowIdentityOnProfile] = useState(
    Boolean(user?.showIdentityOnProfile),
  );
  const [interests, setInterests] = useState<string[]>(user?.interests ?? []);
  const [preferredLanguages, setPreferredLanguages] = useState<string[]>(
    user?.preferredLanguages ?? ["English"],
  );
  const [profileTheme, setProfileTheme] = useState<ProfileTheme>(user?.profileTheme ?? "default");
  const [joinedGroups, setJoinedGroups] = useState<CommunityGroup[]>([]);
  const [busy, setBusy] = useState(false);
  const [sessionActionBusy, setSessionActionBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!user) return;
    setUsername(user.username);
    setBio(user.bio);
    setAvatarUrl(user.avatarUrl);
    setAge(user.ageGroup);
    setGender(user.gender);
    setProfileIdentity(user.profileIdentity ?? null);
    setProfileIdentityCustom(user.profileIdentityCustom ?? "");
    setShowIdentityOnProfile(Boolean(user.showIdentityOnProfile));
    setInterests(user.interests);
    setPreferredLanguages(user.preferredLanguages ?? ["English"]);
    setProfileTheme(user.profileTheme ?? "default");

    if (!user.isGuest) {
      void apiRequest<{ groups: CommunityGroup[] }>("/api/groups/mine")
        .then((res) => setJoinedGroups(res.groups ?? []))
        .catch(() => {});
    }
  }, [user]);

  const toggleInterest = (item: string) => {
    setInterests((prev) =>
      prev.includes(item) ? prev.filter((x) => x !== item) : [...prev, item],
    );
  };

  const toggleLanguage = (lang: string) => {
    setPreferredLanguages((prev) => {
      if (prev.includes(lang)) {
        return prev.length > 1 ? prev.filter((l) => l !== lang) : prev;
      }
      return [...prev, lang].slice(0, 6);
    });
  };

  const handlePhotoSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const input = e.currentTarget;
    const file = input.files?.[0];
    if (!file) return;
    try {
      const compressed = await compressProfilePhoto(file);
      setAvatarUrl(compressed);
      toast.success("Profile photo compressed to 5 KB or less.");
    } catch (photoError) {
      toast.error(
        photoError instanceof Error
          ? photoError.message
          : "The profile photo could not be compressed.",
      );
    } finally {
      input.value = "";
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!age || !gender) {
      if (!gender) setError("Please select your category (Male, Female, Gay, Lesbian, or Both).");
      return;
    }
    if (profileIdentity === "self_described" && !profileIdentityCustom.trim()) {
      setError("Please enter your self-described identity label or select another option.");
      return;
    }
    setError(null);
    setBusy(true);
    try {
      if (user) {
        const wasLocked = user.ageLocked;
        await updateProfile({
          username,
          bio,
          avatarUrl,
          ageGroup: age,
          gender,
          profileIdentity,
          profileIdentityCustom:
            profileIdentity === "self_described" ? profileIdentityCustom.trim() : "",
          showIdentityOnProfile,
          interests,
          preferredLanguages,
          ...(user.isPremium ? { profileTheme } : {}),
        });
        toast.success("Profile saved.");
        await navigate({ to: wasLocked ? "/app" : "/interests" });
      } else {
        await navigate({ to: "/auth", search: { mode: "signup" } });
      }
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.message : "Could not save profile.");
    } finally {
      setBusy(false);
    }
  };

  const handleSignOutEverywhere = async () => {
    const confirmed = window.confirm(
      "This will sign out your account on every device, including this one. Continue?",
    );
    if (!confirmed) return;

    setSessionActionBusy(true);
    try {
      await logoutAllSessions();
      toast.success("All active sessions were revoked. Sign in again to continue.");
      await navigate({ to: "/auth" });
    } catch (err) {
      toast.error(
        err instanceof ApiRequestError ? err.message : "Could not revoke all active sessions.",
      );
    } finally {
      setSessionActionBusy(false);
    }
  };

  const activeThemeMeta = PROFILE_THEMES.find((t) => t.id === profileTheme) ?? PROFILE_THEMES[0]!;
  const canCustomizeThemes = Boolean(
    user?.isPremium && premiumSettings.features.enhancedProfileCustomization,
  );
  const previewIdentityBadge = formatProfileIdentityBadge(
    profileIdentity,
    profileIdentityCustom,
    showIdentityOnProfile,
  );

  return (
    <div className="min-h-screen bg-background px-4 py-10">
      <div className="mx-auto max-w-xl">
        <div className="mb-6 flex items-center justify-between">
          <Logo />
          <span className="text-sm text-muted-foreground">
            {user?.ageLocked ? "Edit profile" : "Step 1 of 2"}
          </span>
        </div>
        <form
          onSubmit={(e) => void handleSubmit(e)}
          className={`space-y-5 rounded-2xl border p-6 transition-colors ${activeThemeMeta.frameClass}`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="font-display text-2xl font-semibold">Your profile</h1>
              {previewIdentityBadge && (
                <span className="inline-flex items-center gap-1 rounded-full border border-border bg-accent px-2.5 py-0.5 text-xs font-medium text-foreground">
                  <span>{previewIdentityBadge.symbol}</span>
                  <span>{previewIdentityBadge.label}</span>
                </span>
              )}
              {user?.isPremium && (
                <span className="inline-flex items-center gap-1 rounded-full border border-amber-400/40 bg-amber-400/15 px-2.5 py-0.5 text-xs font-semibold text-amber-300">
                  <Crown className="h-3 w-3" /> Premium
                </span>
              )}
            </div>
            {user?.ageLocked && (
              <Link to="/app" className="text-xs text-muted-foreground hover:text-foreground">
                Back to Home
              </Link>
            )}
          </div>

          {error && (
            <p className="rounded-lg border border-destructive/40 bg-destructive/15 px-3 py-2 text-xs text-destructive">
              {error}
            </p>
          )}

          <div className="flex items-center gap-4">
            <span className="grid h-20 w-20 overflow-hidden place-items-center rounded-full bg-accent">
              {avatarUrl ? (
                <img src={avatarUrl} alt="Profile" className="h-full w-full object-cover" />
              ) : (
                <Camera className="h-6 w-6 text-muted-foreground" />
              )}
            </span>
            <label className="cursor-pointer rounded-lg border border-border px-3 py-2 text-sm hover:bg-accent">
              Upload photo
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={handlePhotoSelect}
                className="hidden"
              />
            </label>
            <p className="text-[11px] text-muted-foreground">
              Auto-compressed to a maximum of 5 KB.
            </p>
          </div>
          <label className="block text-sm">
            Name
            <input
              required
              minLength={2}
              maxLength={24}
              placeholder="Maya"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              className="mt-1 w-full rounded-lg border border-input bg-background px-3 py-2.5 outline-hidden focus:border-primary"
            />
          </label>
          <label className="block text-sm">
            Bio
            <textarea
              maxLength={160}
              rows={3}
              placeholder="A line or two about you"
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              className="mt-1 w-full rounded-lg border border-input bg-background px-3 py-2.5 outline-hidden focus:border-primary"
            />
          </label>

          <fieldset className="text-sm">
            <legend className="mb-2">
              Community Category <span className="text-xs text-primary">* Required</span>
            </legend>
            <div
              className="grid grid-cols-2 gap-2 sm:grid-cols-3"
              role="radiogroup"
              aria-label="Gender or category"
            >
              {GENDER_CATEGORIES.map((option) => {
                const selected = gender === option.value;
                return (
                  <button
                    type="button"
                    key={option.value}
                    role="radio"
                    aria-checked={selected}
                    onClick={() => {
                      setGender(option.value);
                      setError(null);
                    }}
                    className={`rounded-lg border py-2.5 text-sm font-medium transition-colors ${
                      selected
                        ? "border-primary bg-primary/15 text-foreground"
                        : "border-border text-muted-foreground hover:border-primary/50 hover:text-foreground"
                    }`}
                  >
                    {option.label}
                  </button>
                );
              })}
            </div>
          </fieldset>

          {/* Voluntary Gender Identity — explicitly separate from Community Category / Orientation */}
          <div className="space-y-3 rounded-xl border border-border bg-background/50 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="flex items-center gap-1.5 text-sm font-medium">
                  <Shield className="h-4 w-4 text-primary" />
                  Profile Identity <span className="text-xs text-muted-foreground">(Optional)</span>
                </p>
                <p className="mt-0.5 text-[11px] text-muted-foreground">
                  Voluntary gender identity — kept private unless you choose to display it. Separate
                  from orientation or community categories.
                </p>
              </div>
              {profileIdentity && (
                <button
                  type="button"
                  onClick={() => {
                    setProfileIdentity(null);
                    setProfileIdentityCustom("");
                    setShowIdentityOnProfile(false);
                  }}
                  className="text-xs text-muted-foreground hover:text-foreground"
                >
                  Clear
                </button>
              )}
            </div>

            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {PROFILE_IDENTITY_OPTIONS.map((opt) => {
                const selected = profileIdentity === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setProfileIdentity(opt.value)}
                    className={`flex items-center justify-center gap-1.5 rounded-lg border px-2.5 py-2 text-xs font-medium transition-colors ${
                      selected
                        ? "border-primary bg-primary/20 text-foreground"
                        : "border-border text-muted-foreground hover:border-primary/40 hover:text-foreground"
                    }`}
                  >
                    <span>{opt.symbol}</span>
                    <span>{opt.label}</span>
                  </button>
                );
              })}
            </div>

            {profileIdentity === "self_described" && (
              <label className="block text-xs">
                Custom identity label
                <input
                  type="text"
                  maxLength={40}
                  placeholder="Enter your preferred identity label"
                  value={profileIdentityCustom}
                  onChange={(e) => setProfileIdentityCustom(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-input bg-background px-3 py-2 text-xs outline-hidden focus:border-primary"
                />
              </label>
            )}

            <label className="flex cursor-pointer items-center justify-between gap-3 rounded-lg border border-border/80 bg-card/70 px-3 py-2.5 text-xs">
              <span className="flex items-center gap-2 text-muted-foreground">
                <Eye className="h-3.5 w-3.5 text-primary" />
                Show my selected identity symbol/label publicly on my profile &amp; friend cards
              </span>
              <input
                type="checkbox"
                checked={showIdentityOnProfile}
                disabled={!profileIdentity}
                onChange={(e) => setShowIdentityOnProfile(e.target.checked)}
                className="accent-primary"
              />
            </label>
          </div>

          <fieldset className="text-sm">
            <legend className="mb-2">
              Age category {user?.ageLocked ? "(locked for safety)" : ""}
            </legend>
            <div className="grid grid-cols-2 gap-2">
              {(
                [
                  ["teen", "13 – 17"],
                  ["adult", "18+"],
                ] as const
              ).map(([v, l]) => (
                <button
                  type="button"
                  key={v}
                  disabled={Boolean(user?.ageLocked && user.ageGroup !== v)}
                  onClick={() => {
                    if (!user?.ageLocked) setAge(v);
                  }}
                  className={`rounded-lg border py-3 ${age === v ? "border-primary bg-primary/15 text-foreground" : "border-border text-muted-foreground"} disabled:opacity-40`}
                >
                  {l}
                </button>
              ))}
            </div>
            <p className="mt-2 text-xs text-muted-foreground">
              Teens and adults use separate spaces and are never matched or allowed to call across
              age groups.
            </p>
          </fieldset>

          <div>
            <div className="mb-2 flex items-center justify-between text-sm">
              <span className="inline-flex items-center gap-1.5">
                <Globe className="h-4 w-4 text-primary" />
                Preferred Languages
              </span>
              <span className="text-xs text-muted-foreground">Used for language filters</span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {LANGUAGE_OPTIONS.map((lang) => {
                const on = preferredLanguages.includes(lang);
                return (
                  <button
                    type="button"
                    key={lang}
                    onClick={() => toggleLanguage(lang)}
                    aria-pressed={on}
                    className={`inline-flex items-center gap-1 rounded-full border px-3 py-1 text-xs transition-colors ${
                      on
                        ? "border-primary bg-primary/20 text-foreground"
                        : "border-border text-muted-foreground hover:border-primary/50"
                    }`}
                  >
                    {on && <Check className="h-3 w-3" />}
                    {lang}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <div className="mb-2 flex items-center justify-between text-sm">
              <span>Interests (optional)</span>
              {interests.length > 0 && (
                <button
                  type="button"
                  onClick={() => setInterests([])}
                  className="text-xs text-muted-foreground hover:text-foreground"
                >
                  Clear all
                </button>
              )}
            </div>
            <div className="flex flex-wrap gap-1.5">
              {INTERESTS.map((item) => {
                const on = interests.includes(item);
                return (
                  <button
                    type="button"
                    key={item}
                    onClick={() => toggleInterest(item)}
                    aria-pressed={on}
                    className={`inline-flex items-center gap-1 rounded-full border px-3 py-1 text-xs transition-colors ${on ? "border-primary bg-primary/20 text-foreground" : "border-border text-muted-foreground hover:border-primary/50"}`}
                  >
                    {on && <Check className="h-3 w-3" />}
                    {item}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Enhanced Profile Customization (Premium) */}
          <div className="rounded-xl border border-amber-400/25 bg-background/50 p-4">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-sm">
              <span className="inline-flex items-center gap-1.5 font-medium text-amber-300">
                <Sparkles className="h-4 w-4" />
                Enhanced Profile Theme
              </span>
              {!canCustomizeThemes && (
                <Link
                  to="/premium"
                  className="inline-flex items-center gap-1 text-xs font-semibold text-amber-300 hover:underline"
                >
                  <Crown className="h-3 w-3" /> Unlock for ₹{premiumSettings.priceInr}/mo
                </Link>
              )}
            </div>
            <div className="grid gap-2 sm:grid-cols-2">
              {PROFILE_THEMES.map((theme) => {
                const locked = theme.premiumOnly && !canCustomizeThemes;
                const active = profileTheme === theme.id;
                return (
                  <button
                    key={theme.id}
                    type="button"
                    disabled={locked}
                    onClick={() => setProfileTheme(theme.id)}
                    className={`flex items-center justify-between rounded-xl border px-3 py-2.5 text-left text-xs transition-colors ${
                      active
                        ? "border-amber-400 bg-amber-400/15 text-foreground"
                        : "border-border bg-background/60 text-muted-foreground hover:border-amber-400/40"
                    } disabled:cursor-not-allowed disabled:opacity-55`}
                  >
                    <div>
                      <p className="font-semibold text-foreground">{theme.label}</p>
                      <p className="text-[11px] text-muted-foreground">{theme.description}</p>
                    </div>
                    {locked ? (
                      <Lock className="h-3.5 w-3.5 shrink-0 text-amber-300" />
                    ) : active ? (
                      <Check className="h-3.5 w-3.5 shrink-0 text-amber-300" />
                    ) : null}
                  </button>
                );
              })}
            </div>
          </div>

          <button
            disabled={!age || !gender || busy}
            className="w-full rounded-lg bg-gradient-brand py-2.5 font-semibold text-primary-foreground disabled:opacity-50"
          >
            {busy ? "Saving…" : user?.ageLocked ? "Save profile" : "Continue"}
          </button>
        </form>

        {user && !user.isGuest && (
          <>
            <section className="mt-6 rounded-2xl border border-border bg-card p-6">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="max-w-md">
                  <h2 className="flex items-center gap-2 font-display text-lg font-semibold">
                    <Shield className="h-4 w-4 text-primary" />
                    Account security
                  </h2>
                  <p className="mt-1 text-xs leading-5 text-muted-foreground">
                    Sign out your account on every device. This also ends the current session, and
                    you will need to sign in again.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void handleSignOutEverywhere()}
                  disabled={sessionActionBusy}
                  className="inline-flex items-center gap-2 rounded-lg border border-destructive/40 px-3 py-2 text-sm font-medium text-destructive transition-colors hover:bg-destructive/10 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <LogOut className="h-4 w-4" />
                  {sessionActionBusy ? "Signing out…" : "Sign out everywhere"}
                </button>
              </div>
            </section>

            <section className="mt-6 rounded-2xl border border-border bg-card p-6">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <UsersRound className="h-4 w-4 text-primary" />
                  <h2 className="font-display text-lg font-semibold">Joined Groups</h2>
                </div>
                <Link to="/groups" className="text-xs font-medium text-primary hover:underline">
                  Browse all groups →
                </Link>
              </div>
              {joinedGroups.length === 0 ? (
                <p className="mt-3 text-xs text-muted-foreground">
                  You haven&apos;t joined any community groups yet. Explore official ₹15 groups or
                  user-created communities anytime.
                </p>
              ) : (
                <ul className="mt-3 divide-y divide-border text-sm">
                  {joinedGroups.map((g) => (
                    <li key={g.id} className="flex items-center justify-between gap-3 py-2.5">
                      <div>
                        <p className="font-medium">{g.name}</p>
                        <p className="text-xs text-muted-foreground">
                          {g.category} · {g.memberCount} members ·{" "}
                          {g.isOfficial ? "Official" : "Community"}
                        </p>
                      </div>
                      <Link
                        to="/groups"
                        className="rounded-lg border border-border px-2.5 py-1 text-xs hover:bg-accent"
                      >
                        Open chat
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </>
        )}
      </div>
    </div>
  );
}

[executed on device: Neeraj-PC (219657e7-5196-4486-98c9-ee60c1241523)]