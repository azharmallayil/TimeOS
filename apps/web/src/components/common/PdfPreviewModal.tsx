import { Download, X } from 'lucide-react';
import { Button } from '@timeos/ui';

export interface PdfPreviewModalProps {
  open: boolean;
  title: string;
  fileName: string;
  objectUrl: string | null;
  onDownload?: () => void;
  onClose: () => void;
}

export function PdfPreviewModal({
  open,
  title,
  fileName,
  objectUrl,
  onDownload,
  onClose,
}: PdfPreviewModalProps) {
  if (!open || !objectUrl) {
    return null;
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Viewing ${fileName}`}
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-sm"
    >
      <div className="flex w-full max-w-4xl flex-col gap-3 rounded-2xl border border-white/15 bg-white p-4 shadow-2xl dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">{title}</h3>
            <p className="font-mono text-[11px] text-slate-500">{fileName}</p>
          </div>
          <div className="flex items-center gap-2">
            {onDownload && (
              <Button type="button" size="sm" variant="secondary" onClick={onDownload}>
                <Download className="h-3.5 w-3.5" />
                Download PDF
              </Button>
            )}
            <Button type="button" size="sm" variant="outline" onClick={onClose}>
              <X className="h-3.5 w-3.5" />
              Close
            </Button>
          </div>
        </div>
        <iframe
          src={objectUrl}
          title={fileName}
          className="h-[70vh] w-full rounded-xl border border-slate-200 dark:border-white/10"
        />
      </div>
    </div>
  );
}
