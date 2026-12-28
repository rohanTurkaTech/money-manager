import { useEffect, RefObject } from "react";
import { scheduleHighlightTarget } from "./highlightTarget";

interface UseDashboardShortcutsProps {
  view?: "dashboard" | "transactions" | "add";
  amountInputRef: RefObject<HTMLInputElement | null>;
  filterBarRef: RefObject<HTMLDivElement | null>;
  filteredTransactions: any[];
  selectedTxIndex: number;
  setSelectedTxIndex: React.Dispatch<React.SetStateAction<number>>;
  setFormData: React.Dispatch<React.SetStateAction<any>>;
  canAddOrEdit: boolean;
  canDelete: boolean;
  canManageMembers?: boolean;
  handleEditClick: (item: any) => void;
  handleDelete: (id: string) => void;
  pushRoute: (path: string) => void;
}

export function useDashboardShortcuts({
  view,
  amountInputRef,
  filterBarRef,
  filteredTransactions,
  selectedTxIndex,
  setSelectedTxIndex,
  setFormData,
  canAddOrEdit,
  canDelete,
  handleEditClick,
  handleDelete,
  pushRoute,
}: UseDashboardShortcutsProps) {
  useEffect(() => {
    const focusAmountClean = (nextType: "expense" | "income") => {
      if (!canAddOrEdit) return;
      if (view === "transactions") {
        try {
          sessionStorage.setItem("mm_new_tx_type", nextType);
        } catch {}
        pushRoute("/transactions/new");
        return;
      }
      if (view !== "add") return;
      setFormData((prev: any) => ({
        ...prev,
        type: nextType,
        amount: String(prev.amount || "").replace(/[^0-9.]/g, ""),
      }));
      setTimeout(() => {
        const el = amountInputRef.current;
        if (!el) return;
        el.blur();
        el.focus();
        el.value = el.value.replace(/[^0-9.]/g, "");
      }, 60);
    };

    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;

      if (e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey && (e.code === "KeyE" || e.key.toLowerCase() === "e" || e.key === "´")) {
        if (view === "transactions" || view === "add") {
          e.preventDefault();
          e.stopPropagation();
          focusAmountClean("expense");
        }
        return;
      }

      if (e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey && (e.code === "KeyI" || e.key.toLowerCase() === "i" || e.key === "ˆ")) {
        if (view === "transactions" || view === "add") {
          e.preventDefault();
          e.stopPropagation();
          focusAmountClean("income");
        }
        return;
      }

      const filterContainer = filterBarRef.current?.parentElement;
      const filterControls = filterContainer
        ? (Array.from(filterContainer.querySelectorAll("button, input, select")) as HTMLElement[])
        : [];
      const activeEl = document.activeElement as HTMLElement | null;
      const filterIdx = activeEl ? filterControls.indexOf(activeEl) : -1;

      if (filterIdx !== -1) {
        if (activeEl instanceof HTMLSelectElement) {
          if (e.key === "Enter") {
            e.preventDefault();
            try {
              (activeEl as HTMLSelectElement & { showPicker?: () => void }).showPicker?.();
            } catch {}
            return;
          }
          if (e.key === "ArrowDown" || e.key === "ArrowUp") return;
          if (e.key === "ArrowRight" && filterIdx < filterControls.length - 1) {
            e.preventDefault();
            filterControls[filterIdx + 1].focus();
            return;
          }
          if (e.key === "ArrowLeft" && filterIdx > 0) {
            e.preventDefault();
            filterControls[filterIdx - 1].focus();
            return;
          }
          if (e.key === "Escape") {
            e.preventDefault();
            activeEl.blur();
            if (filteredTransactions.length > 0) setSelectedTxIndex(0);
            return;
          }
          return;
        }

        if (e.key === "ArrowDown") {
          e.preventDefault();
          activeEl?.blur();
          if (filteredTransactions.length > 0) setSelectedTxIndex(0);
          return;
        }
        if (e.key === "ArrowRight") {
          const isInput = activeEl instanceof HTMLInputElement;
          const atEnd =
            !isInput ||
            activeEl.selectionStart === null ||
            activeEl.selectionStart === activeEl.value.length;
          if (atEnd && filterIdx < filterControls.length - 1) {
            e.preventDefault();
            filterControls[filterIdx + 1].focus();
          }
          return;
        }
        if (e.key === "ArrowLeft") {
          const isInput = activeEl instanceof HTMLInputElement;
          const atStart =
            !isInput ||
            activeEl.selectionStart === null ||
            activeEl.selectionStart === 0;
          if (atStart && filterIdx > 0) {
            e.preventDefault();
            filterControls[filterIdx - 1].focus();
          }
          return;
        }
        return;
      }

      const isTyping =
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable);

      if (isTyping) return;

      if (
        e.code === "KeyE" &&
        !e.metaKey &&
        !e.ctrlKey &&
        !e.altKey &&
        !e.shiftKey &&
        !e.repeat
      ) {
        if (selectedTxIndex >= 0 && filteredTransactions.length > 0) {
          const activeItem = filteredTransactions[selectedTxIndex];
          if (activeItem && canAddOrEdit) {
            e.preventDefault();
            handleEditClick(activeItem);
          }
        } else if (view === "transactions" || view === "add") {
          e.preventDefault();
          scheduleHighlightTarget("export-download", {
            label: "Download CSV",
            shortcutHint: "E",
            focus: false,
          });
          pushRoute("/export");
        }
        return;
      }

      if (filteredTransactions.length === 0) return;

      if (e.key === "ArrowDown") {
        e.preventDefault();
        if (selectedTxIndex >= filteredTransactions.length - 1 && filterControls.length > 0) {
          setSelectedTxIndex(-1);
          filterControls[0].focus();
        } else {
          setSelectedTxIndex((prev) => (prev < 0 ? 0 : prev + 1));
        }
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        if (selectedTxIndex <= 0 && filterControls.length > 0) {
          setSelectedTxIndex(-1);
          filterControls[0].focus();
        } else {
          setSelectedTxIndex((prev) => Math.max(0, prev - 1));
        }
      } else if ((e.key === "Delete" || e.key === "Backspace") && selectedTxIndex >= 0) {
        const activeItem = filteredTransactions[selectedTxIndex];
        if (activeItem && canDelete) {
          e.preventDefault();
          handleDelete(activeItem._id);
        }
      }
    };

    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  });
}
