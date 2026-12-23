import { AlertTriangle, X } from "lucide-react";

interface ConfirmDialogProps {
  title: string;
  message: string;
  confirmLabel?: string;
  danger?: boolean;
  loading?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export default function ConfirmDialog({
  title,
  message,
  confirmLabel = "Confirm",
  danger = false,
  loading = false,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  return (
    <div className="pt-modal-backdrop" onClick={onCancel}>
      <div className="pt-modal" onClick={(e) => e.stopPropagation()}>
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "flex-start",
            gap: 12,
          }}
        >
          <div style={{ display: "flex", gap: 12, alignItems: "center" }}>
            <div className={`pt-icon-box ${danger ? "red" : "purple"}`}>
              <AlertTriangle size={19} />
            </div>
            <h2
              style={{
                margin: 0,
                font: "700 19px 'Space Grotesk', sans-serif",
                color: "#f4f5ff",
              }}
            >
              {title}
            </h2>
          </div>
          <button
            type="button"
            onClick={onCancel}
            style={{
              background: "transparent",
              border: 0,
              color: "#9aa5be",
              cursor: "pointer",
            }}
            aria-label="Close"
          >
            <X size={20} />
          </button>
        </div>

        <p
          style={{
            color: "#adb8d0",
            fontSize: 13,
            lineHeight: 1.7,
            margin: "16px 0 0",
          }}
        >
          {message}
        </p>

        <div className="pt-modal-actions">
          <button
            type="button"
            className="pt-btn pt-btn-secondary"
            onClick={onCancel}
            disabled={loading}
          >
            Cancel
          </button>
          <button
            type="button"
            className={`pt-btn ${danger ? "pt-btn-danger" : "pt-btn-primary"}`}
            onClick={onConfirm}
            disabled={loading}
          >
            {loading ? "Processing..." : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
