import type { ReactNode } from "react";
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { t } from "@/src/crm/i18n";

type Props = {
  open: boolean;
  onClose: () => void;
  title: string;
  size?: "md" | "lg" | "xl";
  children: ReactNode;
};

/** Szerkesztő / új rekord modal: fejléc a címmel, alatta görgethető űrlap. */
export function RecordDialog({ open, onClose, title, size = "md", children }: Props) {
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent size={size}>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription className="sr-only">{t("common.details")}</DialogDescription>
        </DialogHeader>
        <DialogBody>
          <div className="flex flex-col gap-6">{children}</div>
        </DialogBody>
      </DialogContent>
    </Dialog>
  );
}
