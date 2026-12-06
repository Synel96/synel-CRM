import { imageUrl } from "@/src/crm/media";
import { t } from "@/src/crm/i18n";
import { cn } from "@/lib/utils";
import { avatarHue, initials } from "@/src/crm/avatar";

const SIZES = {
  xs: "size-6 text-[0.6rem]",
  sm: "size-8 text-xs",
  md: "size-10 text-sm",
  lg: "size-16 text-lg",
};
const PIXELS = { xs: 48, sm: 64, md: 80, lg: 128 };

/** Profilkép vagy monogram, opcionálisan zöld „bent van” jelzéssel. */
export function Avatar({
  name,
  src,
  size = "sm",
  online,
  className,
}: {
  name: string;
  src?: string | null;
  size?: keyof typeof SIZES;
  /** true: zöld pötty; undefined: nincs jelzés. */
  online?: boolean;
  className?: string;
}) {
  const px = PIXELS[size];
  return (
    <span className={cn("relative inline-flex shrink-0", className)}>
      {src ? (
        <img
          src={imageUrl(src, { width: px, height: px })}
          alt=""
          width={px}
          height={px}
          loading="lazy"
          className={cn(SIZES[size], "rounded-full object-cover")}
        />
      ) : (
        <span
          aria-hidden
          className={cn(
            SIZES[size],
            "inline-flex items-center justify-center rounded-full font-semibold text-white"
          )}
          style={{ backgroundColor: `oklch(0.58 0.13 ${avatarHue(name)})` }}
        >
          {initials(name)}
        </span>
      )}
      {online && (
        <span
          role="img"
          aria-label={t("team.online")}
          title={t("team.online")}
          className="ring-background absolute right-0 bottom-0 size-2.5 rounded-full bg-emerald-500 ring-2"
        />
      )}
    </span>
  );
}
