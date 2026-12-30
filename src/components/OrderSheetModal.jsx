import React, { useEffect } from "react";
import { CloseIcon } from "./Icons";

export default function OrderSheetModal({
  isOpen,
  onClose,
  cafeName,
  tableLabel,
  shortCode,
  items,
  onOpenReview,
}) {
  useEffect(() => {
    if (!isOpen) return undefined;
    const onKey = (e) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div
      className="order-sheet-overlay"
      role="dialog"
      aria-modal="true"
      aria-label="Table Order Sheet"
    >
      <div className="order-sheet-card">
        <div className="order-sheet-top">
          <div>
            <p className="sheet-eyebrow">
              {cafeName ? cafeName.toUpperCase() : "ONE4ALL"} · ORDER SHEET
            </p>
            <h2 className="order-sheet-title">Show to Staff</h2>
          </div>

          <button
            type="button"
            className="sheet-close-btn"
            onClick={onClose}
            aria-label="Close order sheet"
          >
            <CloseIcon size={18} />
          </button>
        </div>

        <div className="order-sheet-code-banner">
          <div>
            <span className="order-sheet-code-label">Order Code</span>
            <strong className="order-sheet-code-value">
              #{shortCode || "0000"}
            </strong>
          </div>
          {tableLabel && (
            <span className="order-sheet-table-pill">Table {tableLabel}</span>
          )}
        </div>

        <p className="order-sheet-instruction">
          Show this to the cashier. Pay at counter as usual.
        </p>

        <ul className="order-sheet-list">
          {items.map((item) => (
            <li key={item.id} className="order-sheet-row">
              <span className="order-sheet-qty">{item.quantity} ×</span>
              <span className="order-sheet-name">{item.name}</span>
            </li>
          ))}
        </ul>

        <div className="order-sheet-actions">
          <button
            type="button"
            className="sheet-primary-btn"
            onClick={() => {
              onClose();
              onOpenReview();
            }}
          >
            Rate the items
          </button>
          <p className="order-sheet-rate-sub">
            Rate after your meal — keep this tab open and tap once done eating.
          </p>
        </div>
      </div>
    </div>
  );
}
