"use client";

import { useEffect, useRef } from "react";

interface UseModalDialogOptions {
  open: boolean;
  onClose: (returnValue: string) => void;
}

function isPointerOutsideDialog(event: PointerEvent, dialog: HTMLDialogElement): boolean {
  const rect = dialog.getBoundingClientRect();
  return (
    event.clientX < rect.left ||
    event.clientX > rect.right ||
    event.clientY < rect.top ||
    event.clientY > rect.bottom
  );
}

/**
 * Coordinates React open state with native HTMLDialogElement.showModal(),
 * restores focus to the opener on close, and adds light-dismiss fallback when closedBy is unsupported.
 */
export function useModalDialog({ open, onClose }: UseModalDialogOptions) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const onCloseRef = useRef(onClose);
  const previousFocusRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    dialog.setAttribute("closedby", "any");

    const handleClose = () => {
      const value = dialog.returnValue;
      dialog.returnValue = "";
      const opener = previousFocusRef.current;
      previousFocusRef.current = null;
      onCloseRef.current(value);
      if (opener && opener.isConnected && typeof opener.focus === "function") {
        window.requestAnimationFrame(() => {
          if (opener.isConnected) {
            opener.focus();
          }
        });
      }
    };

    dialog.addEventListener("close", handleClose);

    if (!("closedBy" in HTMLDialogElement.prototype)) {
      let pressedOutside = false;
      const handlePointerDown = (event: PointerEvent) => {
        pressedOutside = isPointerOutsideDialog(event, dialog);
      };
      const handlePointerUp = (event: PointerEvent) => {
        if (pressedOutside && isPointerOutsideDialog(event, dialog)) {
          dialog.close();
        }
        pressedOutside = false;
      };
      dialog.addEventListener("pointerdown", handlePointerDown);
      dialog.addEventListener("pointerup", handlePointerUp);
      return () => {
        dialog.removeEventListener("close", handleClose);
        dialog.removeEventListener("pointerdown", handlePointerDown);
        dialog.removeEventListener("pointerup", handlePointerUp);
      };
    }

    return () => {
      dialog.removeEventListener("close", handleClose);
    };
  }, []);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      if (document.activeElement instanceof HTMLElement && !dialog.contains(document.activeElement)) {
        previousFocusRef.current = document.activeElement;
      }
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  return dialogRef;
}
