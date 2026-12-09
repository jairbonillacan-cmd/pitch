"use client";

import React, { useId, useRef, useState } from "react";
import {
  avatarPresetRef,
  containsExternalLink,
  MAX_PROFILE_BIO_LENGTH,
  parseAvatarPresetRef,
  profileBioLength,
  type AvatarPresetId,
  type LeagueId,
} from "@pitchlab/contracts/client";
import { Button } from "../../components/ui/primitives";
import { Switch } from "../../components/ui/switch";
import { LeagueBadge } from "../../sports-badges";
import { TopLayerModalDialog } from "../components/TopLayerModalDialog";
import { useMediaQuery, useSafeEffect } from "../hooks";
import { sanitizeInternalHref } from "../navigation-helpers";
import { normalizeSignupHandle, useHandleAvailability } from "../public/use-handle-availability";
import { AvatarPresetPicker } from "./AvatarPresetPicker";
import { Avatar } from "./community-ui";

const FAVORITE_GROUPS: ReadonlyArray<{
  sport: string;
  leagues: ReadonlyArray<{ id: LeagueId; label: string }>;
}> = [
  {
    sport: "Fútbol",
    leagues: [
      { id: "liga-mx" as LeagueId, label: "Liga MX" },
      { id: "premier-league" as LeagueId, label: "Premier League" },
      { id: "laliga" as LeagueId, label: "LaLiga" },
      { id: "bundesliga" as LeagueId, label: "Bundesliga" },
      { id: "serie-a" as LeagueId, label: "Serie A" },
      { id: "ligue-1" as LeagueId, label: "Ligue 1" },
    ],
  },
  { sport: "Fútbol americano", leagues: [{ id: "nfl" as LeagueId, label: "NFL" }] },
  { sport: "Basquetbol", leagues: [{ id: "nba" as LeagueId, label: "NBA" }] },
  { sport: "Hockey", leagues: [{ id: "nhl" as LeagueId, label: "NHL" }] },
];

interface ProfilePrivacy {
  favoriteLeagues: string[];
  publicRecordVisible: boolean;
  showInRanking: boolean;
}

const DEFAULT_PRIVACY: ProfilePrivacy = {
  favoriteLeagues: ["liga-mx", "nfl", "premier-league"],
  publicRecordVisible: true,
  showInRanking: true,
};

export interface EditableProfile {
  displayName: string;
  handle: string;
  bio: string | null;
  xUsername: string | null;
  avatarUrl?: string | null;
}

const ALLOWED_AVATAR_MIME = new Set(["image/jpeg", "image/png", "image/webp"]);
const MAX_AVATAR_BYTES = 2 * 1024 * 1024;
const MOBILE_QUERY = "(max-width: 767px)";

const PROFILE_ERRORS: Readonly<Record<string, string>> = {
  nombre_invalido: "Escribe un nombre de 2 a 40 caracteres.",
  usuario_invalido: "Usa de 3 a 20 caracteres y empieza con una letra.",
  usuario_reservado: "Ese usuario está reservado.",
  usuario_ocupado: "Ese usuario ya está ocupado.",
  bio_invalida: "La bio admite hasta 160 caracteres.",
  bio_con_enlace: "Quita el enlace de tu bio.",
};

const AVATAR_ERRORS: Readonly<Record<string, string>> = {
  almacenamiento_no_disponible: "La foto de perfil estará disponible pronto.",
  almacenamiento_no_configurado: "La foto de perfil estará disponible pronto.",
  archivo_muy_grande: "Elige una imagen de hasta 2 MB.",
  formato_invalido: "Usa una imagen JPG, PNG o WebP.",
  imagen_invalida: "No pudimos procesar esa imagen. Prueba con otra.",
  archivo_requerido: "Elige una imagen.",
};

export function XBrandMark(): React.JSX.Element {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true">
      <path d="M18.9 1.2h3.7l-8.2 9.3L24 22.8h-7.5l-5.9-7.7-6.7 7.7H.2l8.8-10L0 1.2h7.7l5.3 7 5.9-7Zm-1.3 19.4h2L6.6 3.3H4.4l13.2 17.3Z" />
    </svg>
  );
}

export function EditProfileDialog({
  profile,
  xEnabled,
  avatarEnabled = false,
  onChange,
  initialOpen = false,
  checkHandle = true,
}: {
  profile: EditableProfile;
  xEnabled: boolean;
  avatarEnabled?: boolean;
  onChange: (profile: EditableProfile) => void;
  initialOpen?: boolean;
  checkHandle?: boolean;
}): React.JSX.Element {
  const isMobile = useMediaQuery(MOBILE_QUERY, false);
  const [open, setOpen] = useState(initialOpen);
  const [pending, setPending] = useState(false);
  const [displayName, setDisplayName] = useState(profile.displayName);
  const [handle, setHandle] = useState(profile.handle);
  const [bio, setBio] = useState(profile.bio ?? "");
  const [savedAvatarUrl, setSavedAvatarUrl] = useState<string | null>(profile.avatarUrl ?? null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [removePhoto, setRemovePhoto] = useState(false);
  const [selectedPreset, setSelectedPreset] = useState<AvatarPresetId | null>(null);
  const [error, setError] = useState("");
  const [saveIssue, setSaveIssue] = useState("");
  const [privacy, setPrivacy] = useState<ProfilePrivacy>(DEFAULT_PRIVACY);
  const [privacyLoaded, setPrivacyLoaded] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const prefsRequestSeqRef = useRef(0);
  const id = useId();

  useSafeEffect(() => {
    return () => {
      prefsRequestSeqRef.current += 1;
    };
  }, []);

  useSafeEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const cleanHandle = normalizeSignupHandle(handle);
  const handleStatus = useHandleAvailability(handle, open && checkHandle, profile.handle);
  const handleInvalid =
    handleStatus === "invalid" ||
    handleStatus === "reserved" ||
    handleStatus === "taken" ||
    saveIssue === "usuario_ocupado";
  const handleText =
    saveIssue === "usuario_ocupado"
      ? PROFILE_ERRORS.usuario_ocupado
      : {
          idle: "Minúsculas, números y guion bajo.",
          checking: "Revisando…",
          free: `@${cleanHandle} está libre.`,
          taken: `@${cleanHandle} ya está ocupado.`,
          reserved: "Ese usuario está reservado.",
          invalid: "Usa de 3 a 20 caracteres y empieza con una letra.",
        }[handleStatus];
  const bioLength = profileBioLength(bio);
  const bioError =
    bioLength > MAX_PROFILE_BIO_LENGTH
      ? PROFILE_ERRORS.bio_invalida
      : containsExternalLink(bio)
        ? PROFILE_ERRORS.bio_con_enlace
        : null;
  const ready =
    !pending &&
    displayName.trim().length >= 2 &&
    Boolean(cleanHandle) &&
    !handleInvalid &&
    handleStatus !== "checking" &&
    !bioError;

  const effectiveAvatarUrl = removePhoto
    ? null
    : (previewUrl ?? (selectedPreset ? avatarPresetRef(selectedPreset) : savedAvatarUrl));
  const activePreset = selectedFile ? null : (selectedPreset ?? (removePhoto ? null : parseAvatarPresetRef(savedAvatarUrl)));
  const avatarInitials =
    (displayName.trim() || profile.displayName)
      .split(/\s+/)
      .filter(Boolean)
      .map((w) => w[0])
      .join("")
      .slice(0, 2)
      .toUpperCase() || "PL";

  const openEditor = () => {
    setDisplayName(profile.displayName);
    setHandle(profile.handle);
    setBio(profile.bio ?? "");
    setSavedAvatarUrl(profile.avatarUrl ?? null);
    setSelectedFile(null);
    setPreviewUrl(null);
    setRemovePhoto(false);
    setSelectedPreset(null);
    if (fileInputRef.current) fileInputRef.current.value = "";
    setError("");
    setSaveIssue("");
    setOpen(true);
    setPrivacyLoaded(false);
    const prefsSeq = prefsRequestSeqRef.current + 1;
    prefsRequestSeqRef.current = prefsSeq;
    void fetch("/api/me/preferences", { credentials: "same-origin" })
      .then((r) => (r.ok ? r.json() : null))
      .then((data: ({ preferences?: Partial<ProfilePrivacy> } & Partial<ProfilePrivacy>) | null) => {
        if (prefsSeq !== prefsRequestSeqRef.current) return;
        const p = data?.preferences ?? data;
        if (p) {
          setPrivacy({
            favoriteLeagues:
              Array.isArray(p.favoriteLeagues) && p.favoriteLeagues.length > 0
                ? p.favoriteLeagues
                : DEFAULT_PRIVACY.favoriteLeagues,
            publicRecordVisible: p.publicRecordVisible ?? true,
            showInRanking: p.showInRanking ?? true,
          });
        }
      })
      .catch((err: unknown) => {
        void err;
      })
      .finally(() => {
        if (prefsSeq === prefsRequestSeqRef.current) setPrivacyLoaded(true);
      });
  };

  const toggleLeague = (league: string) => {
    setPrivacy((prev) => {
      const has = prev.favoriteLeagues.includes(league);
      if (has && prev.favoriteLeagues.length === 1) return prev;
      return {
        ...prev,
        favoriteLeagues: has
          ? prev.favoriteLeagues.filter((l) => l !== league)
          : [...prev.favoriteLeagues, league],
      };
    });
  };

  const handleSelectAvatar = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    if (!ALLOWED_AVATAR_MIME.has(file.type)) {
      setError(AVATAR_ERRORS.formato_invalido ?? "Usa una imagen JPG, PNG o WebP.");
      event.target.value = "";
      return;
    }
    if (file.size > MAX_AVATAR_BYTES) {
      setError(AVATAR_ERRORS.archivo_muy_grande ?? "Elige una imagen de hasta 2 MB.");
      event.target.value = "";
      return;
    }
    setError("");
    setSelectedFile(file);
    setSelectedPreset(null);
    setRemovePhoto(false);
    setPreviewUrl(URL.createObjectURL(file));
  };

  const handleSelectPreset = (presetId: AvatarPresetId) => {
    setError("");
    setSelectedFile(null);
    setPreviewUrl(null);
    setRemovePhoto(false);
    if (fileInputRef.current) fileInputRef.current.value = "";
    setSelectedPreset(presetId);
  };

  const handleRemoveAvatar = () => {
    setError("");
    setSelectedFile(null);
    setSelectedPreset(null);
    setPreviewUrl(null);
    if (fileInputRef.current) fileInputRef.current.value = "";
    if (savedAvatarUrl) {
      setRemovePhoto(true);
    }
  };

  const save = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!ready) return;
    setPending(true);
    setError("");
    setSaveIssue("");
    try {
      let nextAvatarUrl = savedAvatarUrl;
      let avatarSavedOnServer = false;
      if (selectedFile) {
        const formData = new FormData();
        formData.append("file", selectedFile);
        const uploadRes = await fetch("/api/me/avatar", {
          method: "POST",
          body: formData,
        });
        if (!uploadRes.ok) {
          const uploadErr = (await uploadRes.json().catch(() => ({}))) as { error?: string };
          setError(
            AVATAR_ERRORS[uploadErr.error ?? ""] ??
              "No pudimos subir tu foto. Intenta de nuevo.",
          );
          return;
        }
        const uploaded = (await uploadRes.json()) as { avatarUrl?: string | null };
        nextAvatarUrl = uploaded.avatarUrl ?? null;
        avatarSavedOnServer = true;
        setSavedAvatarUrl(nextAvatarUrl);
        setSelectedFile(null);
        setPreviewUrl(null);
      } else if (selectedPreset) {
        const presetRes = await fetch("/api/me/avatar/preset", {
          method: "PUT",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ presetId: selectedPreset }),
        });
        if (!presetRes.ok) {
          setError("No pudimos guardar tu avatar. Intenta de nuevo.");
          return;
        }
        const presetSaved = (await presetRes.json()) as { avatarUrl?: string | null };
        nextAvatarUrl = presetSaved.avatarUrl ?? avatarPresetRef(selectedPreset);
        avatarSavedOnServer = true;
        setSavedAvatarUrl(nextAvatarUrl);
        setSelectedPreset(null);
      } else if (removePhoto && savedAvatarUrl) {
        const delRes = await fetch("/api/me/avatar", { method: "DELETE" });
        if (!delRes.ok) {
          setError("No pudimos quitar tu foto. Intenta de nuevo.");
          return;
        }
        nextAvatarUrl = null;
        avatarSavedOnServer = true;
        setSavedAvatarUrl(null);
        setRemovePhoto(false);
      }

      const response = await fetch("/api/me/profile", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ displayName, handle: cleanHandle, bio }),
      });
      if (response.ok) {
        const patched = (await response.json()) as EditableProfile;
        if (privacyLoaded) {
          const prefRes = await fetch("/api/me/preferences", {
            method: "PUT",
            headers: { "content-type": "application/json" },
            body: JSON.stringify(privacy),
          });
          if (!prefRes.ok) {
            setError(
              "Guardamos tu perfil, pero no tus ligas ni tu privacidad. Intenta de nuevo.",
            );
            onChange({
              ...patched,
              avatarUrl: patched.avatarUrl !== undefined ? patched.avatarUrl : nextAvatarUrl,
            });
            return;
          }
        }
        onChange({
          ...patched,
          avatarUrl: patched.avatarUrl !== undefined ? patched.avatarUrl : nextAvatarUrl,
        });
        setOpen(false);
        return;
      }
      if (avatarSavedOnServer) {
        onChange({ ...profile, avatarUrl: nextAvatarUrl });
      }
      const result = (await response.json()) as { error?: string };
      const issue = result.error ?? "";
      setSaveIssue(issue);
      setError(PROFILE_ERRORS[issue] ?? "No pudimos guardar tu perfil. Intenta de nuevo.");
    } catch (err: unknown) {
      void err;
      setError("No pudimos guardar tu perfil. Intenta de nuevo.");
    } finally {
      setPending(false);
    }
  };

  const updateX = async () => {
    if (pending || (!xEnabled && !profile.xUsername)) return;
    setPending(true);
    setError("");
    try {
      const response = await fetch("/api/me/profile/x", {
        method: profile.xUsername ? "DELETE" : "POST",
      });
      if (!response.ok) throw new Error(String(response.status));
      if (profile.xUsername) {
        onChange({ ...profile, xUsername: null });
      } else {
        const result = (await response.json()) as { url?: string };
        const safeAuthUrl = (() => {
          const internal = sanitizeInternalHref(result.url);
          if (internal) return internal;
          if (typeof result.url !== "string") return null;
          const trimmed = result.url.trim();
          if (!trimmed || /[\u0000-\u001f\u007f]/.test(trimmed)) return null;
          try {
            const parsed = new URL(trimmed);
            const host = parsed.hostname.toLowerCase();
            if (
              parsed.protocol !== "https:" ||
              parsed.port !== "" ||
              parsed.username ||
              parsed.password ||
              !(
                host === "x.com" ||
                host.endsWith(".x.com") ||
                host === "twitter.com" ||
                host.endsWith(".twitter.com")
              )
            ) {
              return null;
            }
            return parsed.toString();
          } catch (err) {
            void err;
            return null;
          }
        })();
        if (!safeAuthUrl) throw new Error("invalid_redirect_url");
        window.location.assign(safeAuthUrl);
      }
    } catch (err: unknown) {
      void err;
      setError(profile.xUsername ? "No pudimos desconectar X." : "No pudimos conectar X.");
    } finally {
      setPending(false);
    }
  };

  const fields = (
    <form className="pl-profile-editor-form" onSubmit={save}>
      <div className="pl-profile-editor-avatar">
        <Avatar
          initials={avatarInitials}
          avatarUrl={effectiveAvatarUrl}
          gradVar="var(--avatar-grad-3)"
          size={56}
        />
        <div className="pl-profile-editor-avatar-copy">
          <strong>Foto de perfil</strong>
          <span>{avatarEnabled ? "JPG, PNG o WebP · máx. 2 MB" : "Pronto"}</span>
        </div>
        <div className="pl-profile-editor-avatar-actions">
          {avatarEnabled ? (
            <>
              <input
                ref={fileInputRef}
                id={`${id}-avatar`}
                name="avatar"
                type="file"
                accept="image/jpeg,image/png,image/webp"
                className="pl-visually-hidden"
                disabled={pending}
                onChange={handleSelectAvatar}
              />
              <label
                htmlFor={`${id}-avatar`}
                className={`pl-profile-editor-file-btn ${pending ? "is-disabled" : ""}`.trim()}
              >
                {effectiveAvatarUrl ? "Cambiar" : "Elegir foto"}
              </label>
            </>
          ) : (
            <Button type="button" variant="secondary" size="sm" disabled>
              Subir foto
            </Button>
          )}
          {effectiveAvatarUrl ? (
            <Button
              type="button"
              variant="secondary"
              size="sm"
              disabled={pending}
              onClick={handleRemoveAvatar}
            >
              Quitar
            </Button>
          ) : null}
        </div>
      </div>

      <AvatarPresetPicker
        name={`${id}-avatar-preset`}
        initials={avatarInitials}
        value={activePreset}
        disabled={pending}
        onSelect={handleSelectPreset}
      />

      <div className="pl-profile-editor-field">
        <label htmlFor={`${id}-display-name`} className="label">
          Nombre
        </label>
        <input
          id={`${id}-display-name`}
          className="input"
          required
          autoComplete="nickname"
          maxLength={40}
          value={displayName}
          onChange={(event) => setDisplayName(event.currentTarget.value)}
        />
      </div>

      <div className="pl-profile-editor-field" data-invalid={handleInvalid ? "true" : undefined}>
        <label htmlFor={`${id}-handle-input`} className="label">
          Usuario
        </label>
        <input
          id={`${id}-handle-input`}
          className="input"
          required
          autoCapitalize="none"
          autoComplete="off"
          spellCheck={false}
          maxLength={21}
          aria-invalid={handleInvalid || undefined}
          aria-describedby={`${id}-handle`}
          value={handle}
          onChange={(event) => {
            setHandle(event.currentTarget.value);
            setSaveIssue("");
          }}
        />
        <p id={`${id}-handle`} className="pl-profile-editor-hint" aria-live="polite">
          {handleText}
        </p>
      </div>

      <div className="pl-profile-editor-field" data-invalid={bioError ? "true" : undefined}>
        <label htmlFor={`${id}-bio-input`} className="label">
          Bio
        </label>
        <textarea
          id={`${id}-bio-input`}
          className="textarea"
          rows={3}
          maxLength={MAX_PROFILE_BIO_LENGTH * 2}
          aria-invalid={Boolean(bioError) || undefined}
          aria-describedby={`${id}-bio`}
          value={bio}
          onChange={(event) => setBio(event.currentTarget.value)}
        />
        <div className="pl-profile-editor-bio-hint" id={`${id}-bio`}>
          <span>{bioError ?? "Opcional"}</span>
          <span className="num">
            {bioLength}/{MAX_PROFILE_BIO_LENGTH}
          </span>
        </div>
      </div>

      <section className="pl-profile-editor-section" aria-labelledby={`${id}-leagues`}>
        <h3 id={`${id}-leagues`}>Ligas y deportes favoritos</h3>
        <p className="pl-profile-editor-hint">
          Se muestran en tu perfil y ordenan tu Inicio. Elige al menos una.
        </p>
        {FAVORITE_GROUPS.map((group) => (
          <div
            key={group.sport}
            className="pl-profile-editor-leagues"
            role="group"
            aria-label={group.sport}
          >
            <span className="pl-profile-editor-sport">{group.sport}</span>
            <div className="pl-profile-editor-chips">
              {group.leagues.map((l) => {
                const on = privacy.favoriteLeagues.includes(l.id);
                return (
                  <button
                    key={l.id}
                    type="button"
                    className={`pl-profile-editor-chip ${on ? "is-on" : ""}`.trim()}
                    aria-pressed={on}
                    disabled={pending || !privacyLoaded}
                    onClick={() => toggleLeague(l.id)}
                  >
                    <LeagueBadge league={l.id} label={l.label} size={16} />
                    <span>{l.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </section>

      <section className="pl-profile-editor-section" aria-labelledby={`${id}-privacy`}>
        <h3 id={`${id}-privacy`}>Privacidad</h3>
        <div className="pl-profile-editor-toggle">
          <div>
            <strong id={`${id}-public`}>Perfil público</strong>
            <span id={`${id}-public-desc`}>
              {privacy.publicRecordVisible
                ? "Cualquier socio puede ver tu récord y tus publicaciones."
                : "Tu récord y tus publicaciones solo los ves tú."}
            </span>
          </div>
          <Switch
            className="pl-acct-switch"
            aria-labelledby={`${id}-public`}
            aria-describedby={`${id}-public-desc`}
            isSelected={privacy.publicRecordVisible}
            isDisabled={pending || !privacyLoaded}
            onChange={(next) =>
              setPrivacy((prev) => ({
                ...prev,
                publicRecordVisible: next,
                showInRanking: next ? prev.showInRanking : false,
              }))
            }
          >
            <Switch.Control className="pl-acct-switch-control">
              <Switch.Thumb className="pl-acct-switch-thumb" />
            </Switch.Control>
          </Switch>
        </div>
        <div className="pl-profile-editor-toggle">
          <div>
            <strong id={`${id}-ranking`}>Aparecer en los rankings</strong>
            <span id={`${id}-ranking-desc`}>
              {privacy.publicRecordVisible
                ? "Comparte tu récord para entrar a las tablas de la comunidad."
                : "Necesitas un perfil público para aparecer en los rankings."}
            </span>
          </div>
          <Switch
            className="pl-acct-switch"
            aria-labelledby={`${id}-ranking`}
            aria-describedby={`${id}-ranking-desc`}
            isSelected={privacy.showInRanking}
            isDisabled={pending || !privacyLoaded || !privacy.publicRecordVisible}
            onChange={(next) => setPrivacy((prev) => ({ ...prev, showInRanking: next }))}
          >
            <Switch.Control className="pl-acct-switch-control">
              <Switch.Thumb className="pl-acct-switch-thumb" />
            </Switch.Control>
          </Switch>
        </div>
      </section>

      <section className="pl-profile-editor-accounts" aria-labelledby={`${id}-accounts`}>
        <h3 id={`${id}-accounts`}>Cuentas conectadas</h3>
        <div className="pl-profile-editor-provider">
          <XBrandMark />
          <div>
            <strong>X</strong>
            <span>{profile.xUsername ? `@${profile.xUsername}` : xEnabled ? null : "Pronto"}</span>
          </div>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            aria-label={profile.xUsername ? "Desconectar X" : "Conectar X"}
            disabled={pending || (!xEnabled && !profile.xUsername)}
            onClick={() => void updateX()}
          >
            {profile.xUsername ? "Desconectar" : "Conectar"}
          </Button>
        </div>
      </section>

      {error ? (
        <p className="pl-profile-editor-error" role="alert">
          {error}
        </p>
      ) : null}
      <div className="pl-profile-editor-actions">
        <Button
          type="button"
          variant="secondary"
          size="sm"
          disabled={pending}
          onClick={() => setOpen(false)}
        >
          Cancelar
        </Button>
        <Button type="submit" variant="primary" size="sm" disabled={!ready}>
          Guardar
        </Button>
      </div>
    </form>
  );

  return (
    <>
      <Button type="button" variant="primary" size="sm" onClick={openEditor}>
        Editar perfil
      </Button>
      <TopLayerModalDialog
        open={open}
        onClose={() => {
          if (!pending) setOpen(false);
        }}
        ariaLabelledBy={`${id}-editor-title`}
        variant={isMobile ? "drawer" : "modal"}
        maxWidth="34rem"
        dialogClassName={isMobile ? "pl-profile-editor-drawer" : "pl-profile-editor-dialog"}
      >
        <div className="pl-profile-editor pl-sheet-scroll">
          {isMobile ? <div className="pl-sheet-drag-zone pl-sheet-handle" aria-hidden="true" /> : null}
          <h2 id={`${id}-editor-title`} className="pl-profile-editor-title">
            Editar perfil
          </h2>
          {fields}
        </div>
      </TopLayerModalDialog>
    </>
  );
}
