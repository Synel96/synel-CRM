import { useId, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardTitle } from "@/components/ui/card";
import { Input, Label } from "@/components/ui/input";
import { Avatar } from "./Avatar";
import { useAuth } from "./AuthGate";
import { roleLabel, t, type MessageKey } from "@/src/crm/i18n";
import { getImageUploader, UploadError } from "@/src/crm/media";
import { getApiClient } from "@/src/crm/remote";

const UPLOAD_ERROR: Record<UploadError["code"], MessageKey> = {
  "not-image": "photos.readError",
  "too-large": "photos.tooLarge",
  network: "photos.networkError",
  rejected: "photos.rejected",
  aborted: "photos.aborted",
};

/** Beállítások: a bejelentkezett felhasználó adatai; a neve és a profilképe szerkeszthető. */
export function ProfileCard() {
  const auth = useAuth();
  const id = useId();
  const fileRef = useRef<HTMLInputElement>(null);
  const user = auth?.status === "authenticated" ? auth.user : null;
  const [name, setName] = useState(user?.name ?? "");
  const [busy, setBusy] = useState<"name" | "avatar" | null>(null);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  if (!user) return null;

  const run = async (kind: "name" | "avatar", action: () => Promise<void>) => {
    setBusy(kind);
    setMessage(null);
    try {
      await action();
      setMessage({ ok: true, text: t("users.saved") });
    } catch (e) {
      setMessage({
        ok: false,
        text: e instanceof UploadError ? t(UPLOAD_ERROR[e.code]) : t("users.error"),
      });
    } finally {
      setBusy(null);
    }
  };
  const client = getApiClient();
  const saveName = () => run("name", async () => client?.updateProfile({ name: name.trim() }));
  const upload = (file: File) =>
    run("avatar", async () => {
      const image = await getImageUploader().upload(file, { folder: "avatars" });
      await client?.updateProfile({ avatar: image.url });
    });
  const removeAvatar = () => run("avatar", async () => client?.updateProfile({ avatar: "" }));
  const displayName = user.name || user.username;

  return (
    <Card id="profile">
      <CardTitle>{t("users.profile")}</CardTitle>
      <p className="text-muted-foreground text-xs">{t("users.profileHint")}</p>
      <div className="flex items-center gap-4">
        <Avatar name={displayName} src={user.avatar} size="lg" />
        <div className="flex flex-wrap gap-2">
          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            className="sr-only"
            tabIndex={-1}
            aria-label={t("users.avatarUpload")}
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              if (file) void upload(file);
            }}
          />
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={busy !== null}
            onClick={() => fileRef.current?.click()}
          >
            {user.avatar ? t("users.avatarChange") : t("users.avatarUpload")}
          </Button>
          {user.avatar && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={busy !== null}
              onClick={() => void removeAvatar()}
            >
              {t("users.avatarRemove")}
            </Button>
          )}
        </div>
      </div>
      <form
        className="flex flex-col gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          void saveName();
        }}
      >
        <div className="flex flex-col gap-1.5">
          <Label htmlFor={`${id}-name`}>{t("users.name")}</Label>
          <div className="flex gap-2">
            <Input
              id={`${id}-name`}
              autoComplete="name"
              required
              maxLength={150}
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
            <Button type="submit" variant="outline" disabled={busy !== null || !name.trim()}>
              {t("users.save")}
            </Button>
          </div>
        </div>
        <dl className="grid grid-cols-[9rem_1fr] gap-x-3 gap-y-1.5 text-sm">
          <dt className="text-muted-foreground">{t("users.username")}</dt>
          <dd className="min-w-0 truncate">{user.username}</dd>
          {user.permissions && (
            <>
              <dt className="text-muted-foreground">{t("users.role")}</dt>
              <dd>{roleLabel(user.permissions.role)}</dd>
            </>
          )}
        </dl>
        {message && (
          <p
            role="status"
            className={message.ok ? "text-sm text-emerald-600" : "text-destructive text-sm"}
          >
            {message.text}
          </p>
        )}
      </form>
    </Card>
  );
}
