"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "@/components/ui/sonner";
import {
  Copy,
  Search,
  Trash2,
  Plus,
  Upload,
  Loader2,
  FileUp,
  FileText,
  User,
  Users,
  Star,
  ChevronLeft,
  ChevronRight,
  ChevronsRight,
  X,
  AlertTriangle,
  CheckSquare,
  Square,
  ClipboardPaste,
} from "lucide-react";
import { getAgencyAdminAuthHeaders } from "@/lib/agencyAdminAuth";
import { adminPath } from "@/lib/routes";
import { readSafeJson } from "@/lib/safeJson";
import {
  MAX_CONTRACT_PDF_IMPORTS,
  validateContractPdfSelection,
} from "@/lib/contractPdfImport";
import { extractLabeledContractPdf, extractLabeledContractText, type LocalContractDraft } from "@/components/pdf-autofill";

type EmployerRow = {
  recordRef: string;
  ref: string;
  date: string;
  employer: string;
  employerNationality: string;
  spouse: string;
  spouseNationality: string;
  maid: string;
  maidNationality: string;
  maidPhoto: string;
};

const PAGE_SIZE = 20;
const CONTRACT_IMPORT_BATCH_SIZE = MAX_CONTRACT_PDF_IMPORTS;

type EmployerCounts = { total: number; employers: number | null; spouses: number | null; maids: number | null };

// ─── Shared grid layout ────────────────────────────────────────────────────────
// Must be identical in the header row and every data row.
// Columns: Ref | Date | Employer | Spouse | Maid | Checkbox
const GRID_COLS = "80px 120px minmax(0,1.4fr) minmax(0,1fr) minmax(0,1.2fr) 44px";
// Both the sticky header row and every data row MUST use this same padding.
// Any difference here is what causes the columns to look misaligned.
const ROW_PX = "px-3";

/* ─── helpers ── */
const getPrimaryPhoto = (maid: Record<string, unknown>): string => {
  const arr = Array.isArray(maid.photoDataUrls)
    ? maid.photoDataUrls.filter(
        (v): v is string => typeof v === "string" && v.trim().length > 0,
      )
    : [];
  return arr[0] || String(maid.photoDataUrl ?? "").trim();
};

const sortByRefDesc = (rows: EmployerRow[]): EmployerRow[] =>
  [...rows].sort((a, b) => {
    const na = parseInt(a.ref, 10);
    const nb = parseInt(b.ref, 10);
    const aIsNum = !isNaN(na);
    const bIsNum = !isNaN(nb);
    if (aIsNum && bIsNum) return nb - na;
    if (aIsNum) return -1;
    if (bIsNum) return 1;
    return a.ref.localeCompare(b.ref);
  });

/* ─── Skeleton row ── */
function SkeletonRow() {
  return (
    <div
      className="animate-pulse grid items-center gap-3 rounded-xl px-3 py-3"
      style={{ gridTemplateColumns: GRID_COLS }}
    >
      <div className="h-7 w-14 rounded-lg bg-gray-100" />
      <div className="h-4 w-20 rounded-lg bg-gray-100" />
      <div className="flex items-center gap-2.5">
        <div className="h-8 w-8 rounded-full bg-gray-100 shrink-0" />
        <div className="h-4 flex-1 rounded-lg bg-gray-100" />
      </div>
      <div className="flex items-center gap-2">
        <div className="h-7 w-7 rounded-full bg-gray-100 shrink-0" />
        <div className="h-4 flex-1 rounded-lg bg-gray-100" />
      </div>
      <div className="flex items-center gap-2">
        <div className="h-9 w-7 rounded bg-gray-100 shrink-0" />
        <div className="h-4 flex-1 rounded-lg bg-gray-100" />
      </div>
      <div className="h-5 w-5 rounded bg-gray-100 mx-auto" />
    </div>
  );
}

/* ─── Confirm delete modal ── */
function ConfirmModal({
  count,
  onConfirm,
  onCancel,
}: {
  count: number;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm">
      <div className="mx-4 w-full max-w-sm rounded-3xl border border-red-100 bg-white p-6 shadow-2xl">
        <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-red-100">
          <AlertTriangle className="h-7 w-7 text-red-600" />
        </div>
        <p className="text-[20px] font-bold text-gray-900 mb-1.5">
          Delete {count} contract{count !== 1 ? "s" : ""}?
        </p>
        <p className="text-[15px] text-gray-500 leading-relaxed mb-6">
          This action cannot be undone. The selected contract records and their
          employment details will be removed. Employer portal login accounts are
          not deleted.
        </p>
        <div className="flex gap-3">
          <button
            onClick={onCancel}
            className="flex-1 rounded-2xl border border-gray-200 bg-gray-50 py-3 text-[15px] font-semibold text-gray-700 hover:bg-gray-100 transition-colors"
          >
            Cancel
          </button>
          <button
            onClick={onConfirm}
            className="flex-1 rounded-2xl bg-red-600 py-3 text-[15px] font-semibold text-white hover:bg-red-700 transition-colors"
          >
            Delete
          </button>
        </div>
      </div>
    </div>
  );
}

type ContractPdfImportItem = {
  id: string;
  name: string;
  source: "pdf" | "pasted";
  status: "reading" | "ready" | "saving" | "created" | "error";
  draft?: LocalContractDraft;
  error?: string;
  selected: boolean;
};

function BulkContractPdfImport({ open, onClose, existingReferences, onCreated }: {
  open: boolean;
  onClose: () => void;
  existingReferences: string[];
  onCreated: () => Promise<void>;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [items, setItems] = useState<ContractPdfImportItem[]>([]);
  const [pastedDetails, setPastedDetails] = useState("");
  const [isReading, setIsReading] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [saveProgress, setSaveProgress] = useState<{ current: number; total: number } | null>(null);
  const [isDragOver, setIsDragOver] = useState(false);
  const pdfImportCount = items.filter((item) => item.source === "pdf").length;
  const remainingPdfImports = Math.max(0, MAX_CONTRACT_PDF_IMPORTS - pdfImportCount);

  useEffect(() => {
    if (!open) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- clear the import dialog state on close
      setItems([]);
      setPastedDetails("");
      setIsReading(false);
      setIsSaving(false);
      setSaveProgress(null);
    }
  }, [open]);

  const addFiles = async (fileList: FileList | File[]) => {
    const files = Array.from(fileList);
    if (inputRef.current) inputRef.current.value = "";
    const validationError = validateContractPdfSelection(files, remainingPdfImports);
    if (validationError) {
      toast.error(validationError);
      return;
    }
    setIsReading(true);
    const currentItems = [...items];
    const seenRefs = new Set([
      ...existingReferences.map((ref) => ref.trim().toLowerCase()),
      ...currentItems.flatMap((item) => item.draft ? [String(item.draft.agency.caseReferenceNumber ?? "").trim().toLowerCase()] : []),
    ].filter(Boolean));
    let nextFileIndex = 0;
    const readNextFile = async () => {
      while (nextFileIndex < files.length) {
        const file = files[nextFileIndex++];
        const item: ContractPdfImportItem = {
          id: `${file.name}-${Date.now()}-${Math.random()}`,
          name: file.name,
          source: "pdf",
          status: "reading",
          selected: true,
        };
        currentItems.push(item);
        setItems([...currentItems]);
        try {
          let draft: LocalContractDraft | null;
          try {
            draft = await extractLabeledContractPdf(file);
          } catch (error) {
            const message = error instanceof Error ? error.message : "";
            const actionablePdfError = /^(?:PDF is too large|PDF has too many pages|PDF text is too long|Reading this PDF took too long)/i.test(message);
            throw new Error(actionablePdfError ? message : "We couldn't open this PDF. Choose another file or paste the contract details instead.");
          }
          if (!draft) throw new Error("We couldn't read this contract. Try a clearer PDF or paste the contract details instead.");
          const reference = String(draft.agency.caseReferenceNumber ?? "").trim();
          const employerName = String(draft.employer.name ?? "").trim();
          if (!reference) throw new Error("This contract is missing a reference number. Check the file and try again.");
          if (!employerName) throw new Error("Please check that this contract includes the employer's name.");
          if (seenRefs.has(reference.toLowerCase())) throw new Error("This contract reference is already in your contracts list or this import.");
          seenRefs.add(reference.toLowerCase());
          Object.assign(item, { status: "ready", draft });
        } catch (error) {
          Object.assign(item, { status: "error", error: error instanceof Error ? error.message : "Could not read this PDF." });
        }
        setItems([...currentItems]);
      }
    };
    try {
      // A small worker pool keeps batches moving while limiting PDF.js worker
      // memory use. One slow PDF cannot hold all the later files in the queue.
      await Promise.all(Array.from({ length: Math.min(3, files.length) }, () => readNextFile()));
    } finally {
      setIsReading(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  };

  const addPastedDetails = async () => {
    let blocks = pastedDetails
      .split(/^\s*(?:-{3,}|={3,}(?:\s*contract\b[^\n]*)?)\s*$/gim)
      .map((block) => block.trim())
      .filter(Boolean);
    if (blocks.length === 1) {
      const source = blocks[0];
      const refLabels = [...source.matchAll(/^[ \t]*(?:case\s+reference\s+(?:number|no\.?|#)|case\s+ref(?:erence)?(?:\s+no\.?|#)?|ref\.?\s*no\.?|reference\s*(?:number|no\.?))\s*[:#]/gim)];
      if (refLabels.length > 1) {
        const starts = refLabels.map((match) => match.index ?? 0);
        blocks = starts.map((start, index) => source.slice(start, starts[index + 1] ?? source.length).trim()).filter(Boolean);
      }
    }
    if (!blocks.length) return;
    const seenRefs = new Set([
      ...existingReferences.map((ref) => ref.trim().toLowerCase()),
      ...items.flatMap((item) => item.draft ? [String(item.draft.agency.caseReferenceNumber ?? "").trim().toLowerCase()] : []),
    ].filter(Boolean));
    const added: ContractPdfImportItem[] = [];
    setIsReading(true);
    try {
      for (const [index, block] of blocks.entries()) {
        const draft = extractLabeledContractText(block);
        const reference = String(draft?.agency.caseReferenceNumber ?? "").trim();
        const employerName = String(draft?.employer.name ?? "").trim();
        const name = `Pasted contract ${index + 1}`;
        let error = "";
        if (!draft) error = "We couldn't find the contract details. Check the information and try again.";
        else if (!reference) error = "Add a Case Reference Number to this contract before adding it.";
        else if (!employerName) error = "Add the employer's name to this contract before adding it.";
        else if (seenRefs.has(reference.toLowerCase())) error = "This contract reference is already in your contracts list or this import.";
        if (reference) seenRefs.add(reference.toLowerCase());
        added.push({
          id: `${name}-${Date.now()}-${Math.random()}`,
          name,
          source: "pasted",
          status: error ? "error" : "ready",
          draft: error ? undefined : draft ?? undefined,
          error: error || undefined,
          selected: true,
        });
      }
      setItems((current) => [...current, ...added]);
      setPastedDetails("");
    } finally {
      setIsReading(false);
    }
  };

  const createSelected = async () => {
    const selectedItems = items.filter((item) => item.status === "ready" && item.selected && item.draft);
    if (!selectedItems.length || isSaving) return;
    setIsSaving(true);
    const selectedIds = new Set(selectedItems.map((item) => item.id));
    setItems((current) => current.map((entry) => selectedIds.has(entry.id) ? { ...entry, status: "saving" } : entry));
    let createdCount = 0;
    let failedCount = 0;
    let shouldRefreshContracts = false;
    try {
      for (let start = 0; start < selectedItems.length; start += CONTRACT_IMPORT_BATCH_SIZE) {
        setSaveProgress({
          current: Math.floor(start / CONTRACT_IMPORT_BATCH_SIZE) + 1,
          total: Math.ceil(selectedItems.length / CONTRACT_IMPORT_BATCH_SIZE),
        });
        const batch = selectedItems.slice(start, start + CONTRACT_IMPORT_BATCH_SIZE);
        const batchIds = new Set(batch.map((item) => item.id));
        let receivedServerResponse = false;
        let responseStatus: number | null = null;
        try {
          const response = await fetch("/api/employers/bulk", {
            method: "POST",
            headers: { "Content-Type": "application/json", ...getAgencyAdminAuthHeaders() },
            signal: AbortSignal.timeout(60_000),
            body: JSON.stringify({
              contracts: batch.map((item) => ({
                maid: item.draft!.maid,
                agency: item.draft!.agency,
                employer: item.draft!.employer,
                spouse: item.draft!.spouse,
                familyMembers: item.draft!.familyMembers,
                notificationDate: {},
              })),
            }),
          });
          receivedServerResponse = true;
          responseStatus = response.status;
          const result = await readSafeJson<{ employers?: Array<{ refCode?: string }>; error?: string }>(response);
          if (!response.ok) {
            const message = response.status === 409
              ? result.error || "A contract with one of these reference numbers is already listed. Check the numbers and try again."
              : response.status >= 500
                ? result.error || "We couldn't save the contracts right now. Please try again in a moment."
                : "We couldn't add these contracts. Please review the details and try again.";
            throw new Error(message);
          }
          if (result.employers?.length !== batch.length) {
            throw new Error("We couldn't confirm that all contracts were added. Refresh your Employment Contracts list before trying again.");
          }
          createdCount += batch.length;
          setItems((current) => current.map((entry) => batchIds.has(entry.id) ? { ...entry, status: "created" } : entry));
        } catch (error) {
          const message = error instanceof DOMException && error.name === "TimeoutError"
            ? "This is taking longer than expected. Refresh the contracts list before trying again; the contracts may already be saved."
            : !receivedServerResponse
              ? "We couldn't confirm these contracts were added. Refresh the contracts list before trying again; some may already be saved."
              : error instanceof Error ? error.message : "We couldn't create these contracts. Please try again.";
          failedCount += batch.length;
          shouldRefreshContracts ||= (error instanceof DOMException && error.name === "TimeoutError") ||
            !receivedServerResponse || (responseStatus !== null && responseStatus >= 500) ||
            message.includes("Refresh the contracts list");
          setItems((current) => current.map((entry) => batchIds.has(entry.id) ? { ...entry, status: "error", error: message } : entry));
        }
      }

      let refreshFailed = false;
      if (createdCount > 0 || shouldRefreshContracts) {
        try {
          await onCreated();
        } catch (error) {
          refreshFailed = true;
          toast.error(error instanceof Error ? `The contracts list couldn't refresh: ${error.message}` : "The contracts list couldn't refresh.");
        }
      }
      if (failedCount > 0) {
        toast.error(`${createdCount} contract${createdCount === 1 ? "" : "s"} added; ${failedCount} could not be confirmed. Review the failed items before retrying.`);
      } else if (refreshFailed) {
        toast.error(`${createdCount} contract${createdCount === 1 ? "" : "s"} saved, but the list could not confirm them. Refresh the contracts list before retrying.`);
      } else {
        toast.success(`${createdCount} contract${createdCount === 1 ? "" : "s"} added to the Employment Contracts list.`);
      }
    } finally {
      setIsSaving(false);
      setSaveProgress(null);
    }
  };

  if (!open) return null;
  const readyCount = items.filter((item) => item.status === "ready" && item.selected).length;
  const statusIcon = (status: ContractPdfImportItem["status"]) => status === "reading" || status === "saving"
    ? <Loader2 className="h-4 w-4 animate-spin text-sky-600" />
    : status === "created" ? <CheckSquare className="h-4 w-4 text-emerald-600" />
      : status === "error" ? <AlertTriangle className="h-4 w-4 text-red-500" />
        : <FileText className="h-4 w-4 text-gray-400" />;

  return (
    <div className="fixed inset-0 z-[90] flex items-center justify-center bg-black/40 p-4 backdrop-blur-sm" onMouseDown={(event) => { if (event.target === event.currentTarget && !isReading && !isSaving) onClose(); }}>
      <div className="flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-2xl">
        <div className="flex items-start justify-between gap-4 border-b border-sky-100 bg-sky-50 px-5 py-4">
          <div>
            <h2 className="text-lg font-bold text-gray-900">Bulk Import Contract PDFs</h2>
            <p className="mt-1 text-sm text-gray-600">Choose up to 25 contract PDFs, review the details, and add them to your Employment Contracts list.</p>
          </div>
          <button type="button" disabled={isReading || isSaving} onClick={onClose} className="rounded-lg p-1 text-gray-500 hover:bg-white disabled:opacity-40" aria-label="Close bulk import"><X className="h-5 w-5" /></button>
        </div>
        <div className="space-y-3 overflow-y-auto p-4">
          <button type="button" disabled={isReading || isSaving || remainingPdfImports === 0} onClick={() => inputRef.current?.click()}
            onDragOver={(event) => { event.preventDefault(); if (!isReading && !isSaving) setIsDragOver(true); }}
            onDragLeave={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setIsDragOver(false); }}
            onDrop={(event) => { event.preventDefault(); setIsDragOver(false); if (!isReading && !isSaving) void addFiles(event.dataTransfer.files); }}
            className={`flex w-full flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed px-4 py-7 text-center disabled:opacity-50 ${isDragOver ? "border-sky-500 bg-sky-100" : "border-sky-200 bg-sky-50/60 hover:border-sky-400 hover:bg-sky-50"}`}>
            <FileUp className="h-7 w-7 text-sky-600" />
            <span className="font-semibold text-gray-800">{isDragOver ? "Drop contract PDFs here" : "Choose contract PDFs or drag them here"}</span>
            <span className="text-xs text-gray-500">
              {remainingPdfImports > 0
                ? `Up to 25 PDFs per import · ${remainingPdfImports} remaining`
                : "You've reached the 10-PDF limit. Remove a file to add another, or start a new import."}
            </span>
          </button>
          <input ref={inputRef} type="file" accept="application/pdf,.pdf" multiple className="hidden" disabled={isReading || isSaving || remainingPdfImports === 0} onChange={(event) => void addFiles(event.currentTarget.files ?? [])} />
          <div className="rounded-xl border border-gray-200 p-3">
            <label htmlFor="contract-details-paste" className="mb-2 flex items-center gap-2 text-sm font-semibold text-gray-800"><ClipboardPaste className="h-4 w-4 text-sky-600" /> Or paste contract details</label>
            <textarea id="contract-details-paste" value={pastedDetails} onChange={(event) => setPastedDetails(event.target.value)} disabled={isReading || isSaving} rows={5} placeholder={'Paste labeled fields, for example:\nREF. NO: 06676\nEmployer Name: Jane Doe\nMaid Name: Mary Smith'} className="w-full resize-y rounded-lg border border-gray-200 p-3 text-sm text-gray-800 outline-none focus:border-sky-400 focus:ring-2 focus:ring-sky-100 disabled:bg-gray-50" />
            <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs text-gray-500">For multiple contracts, put --- on a line between each one. Include a Case Reference Number for every contract, then review the details before adding them.</p>
              <button type="button" onClick={addPastedDetails} disabled={!pastedDetails.trim() || isReading || isSaving} className="inline-flex shrink-0 items-center gap-2 rounded-lg bg-sky-700 px-3 py-2 text-sm font-semibold text-white hover:bg-sky-800 disabled:opacity-40"><ClipboardPaste className="h-4 w-4" /> Review pasted contracts</button>
            </div>
          </div>
          {items.map((item) => {
            const employer = String(item.draft?.employer.name ?? "").trim();
            const maid = String(item.draft?.maid.name ?? "").trim();
            const reference = String(item.draft?.agency.caseReferenceNumber ?? "").trim();
            return (
              <div key={item.id} className={`flex items-start gap-3 rounded-xl border p-3 ${item.status === "error" ? "border-red-200 bg-red-50" : item.status === "created" ? "border-emerald-200 bg-emerald-50" : "border-gray-200 bg-white"}`}>
                <div className="pt-0.5">{item.status === "ready" ? <input type="checkbox" checked={item.selected} onChange={(event) => setItems((current) => current.map((entry) => entry.id === item.id ? { ...entry, selected: event.target.checked } : entry))} aria-label={`Select ${item.name}`} /> : statusIcon(item.status)}</div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold text-gray-800">{item.name}</p>
                  {item.status === "reading" && <p className="mt-1 text-xs text-sky-700">Reading contract details…</p>}
                  {item.status === "ready" && <p className="mt-1 text-xs text-gray-600">Case Ref: <b>{reference}</b> · Employer: {employer || "—"} · Maid: {maid || "—"}</p>}
                  {item.status === "saving" && <p className="mt-1 text-xs text-sky-700">Adding contract to the list…</p>}
                  {item.status === "created" && <p className="mt-1 text-xs font-semibold text-emerald-700">Added to the contracts list</p>}
                  {item.error && <p className="mt-1 text-xs text-red-700">{item.error}</p>}
                </div>
                {!isReading && !isSaving && item.status !== "created" && <button type="button" onClick={() => setItems((current) => current.filter((entry) => entry.id !== item.id))} className="rounded p-1 text-gray-400 hover:bg-white hover:text-red-500" aria-label={`Remove ${item.name}`}><X className="h-4 w-4" /></button>}
              </div>
            );
          })}
        </div>
        <div className="flex items-center justify-between gap-3 border-t border-gray-100 bg-gray-50 px-4 py-3">
          <button type="button" disabled={isReading || isSaving} onClick={onClose} className="rounded-lg px-3 py-2 text-sm font-semibold text-gray-600 hover:bg-gray-200 disabled:opacity-40">Close</button>
          <button type="button" disabled={readyCount === 0 || isReading || isSaving} onClick={() => void createSelected()}
            className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-bold text-white hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-40">
            {isSaving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
            {isSaving
              ? `Adding contracts ${saveProgress?.current ?? 1} of ${saveProgress?.total ?? 1}…`
              : `Add ${readyCount} Contract${readyCount === 1 ? "" : "s"}`}
          </button>
        </div>
      </div>
    </div>
  );
}

/* ─── Maid avatar ── */
function MaidAvatar({ name, photo }: { name: string; photo: string }) {
  const [imgError, setImgError] = useState(false);
  const initials = name
    .split(" ")
    .slice(0, 2)
    .map((w) => w[0])
    .join("")
    .toUpperCase();

  if (photo && !imgError) {
    return (
      <div
        className="h-9 w-7 shrink-0 overflow-hidden border border-gray-200 bg-gray-100"
        style={{ borderRadius: 0 }}
      >
        <img
          src={photo}
          alt={name}
          className="h-full w-full object-cover object-top"
          onError={() => setImgError(true)}
        />
      </div>
    );
  }

  return (
    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-amber-100 text-amber-700 font-bold text-[11px]">
      {initials || <User className="h-4 w-4" />}
    </div>
  );
}

/* ═══════════════════════════════════════════════════════ */
/*                   EmploymentContracts                   */
/* ═══════════════════════════════════════════════════════ */
const EmploymentContracts = () => {
  const router = useRouter();
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [page, setPage] = useState(1);
  const [employers, setEmployers] = useState<EmployerRow[]>([]);
  const [employerCounts, setEmployerCounts] = useState<EmployerCounts | null>(null);
  const [totalResults, setTotalResults] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isMutating, setIsMutating] = useState(false);
  const [searchTerm, setSearchTerm] = useState("");
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [showBulkImport, setShowBulkImport] = useState(false);

  /* ── Selection helpers ── */
  const toggleSelect = (ref: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(ref)) next.delete(ref);
      else next.add(ref);
      return next;
    });
  };

  const toggleAll = () => {
    const currentPageRefs = paginatedEmployers.map((employer) => employer.recordRef);
    if (currentPageRefs.length > 0 && currentPageRefs.every((ref) => selected.has(ref))) {
      setSelected(new Set());
    } else {
      setSelected((previous) => new Set([...previous, ...currentPageRefs]));
    }
  };

  /* ── Filtering & pagination ── */
  const totalPages = Math.max(1, Math.ceil(totalResults / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  const paginatedEmployers = employers;

  if (page !== currentPage) setPage(currentPage);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- reset to page one when the search changes
    setPage(1);
    setSelected(new Set());
  }, [searchTerm]);

  /* ── Load employers ── */
  const loadEmployers = useCallback(async (signal?: AbortSignal) => {
    try {
      setIsLoading(true);
      setLoadError(null);
      const query = new URLSearchParams({ page: String(page), pageSize: String(PAGE_SIZE) });
      if (searchTerm.trim()) query.set("search", searchTerm.trim());
      const response = await fetch(`/api/employers/list?${query.toString()}`, { headers: { ...getAgencyAdminAuthHeaders() }, signal });
      const data = await readSafeJson<{
        employers?: Array<{
          refCode?: string;
          createdAt?: string;
          updatedAt?: string;
          maid?: Record<string, unknown>;
          agency?: Record<string, unknown>;
          employer?: Record<string, unknown>;
          spouse?: Record<string, unknown>;
        }>;
        total?: number;
        counts?: EmployerCounts;
        error?: string;
      }>(response);
      if (!response.ok) throw new Error(data.error || "Failed to load employers");
      if (!Array.isArray(data.employers) || signal?.aborted) return;

      const rows: EmployerRow[] = data.employers.map((record) => {
        const emp = (record.employer as Record<string, unknown>) || {};
        const sp = (record.spouse as Record<string, unknown>) || {};
        const maid = (record.maid as Record<string, unknown>) || {};
        const agency = (record.agency as Record<string, unknown>) || {};
        const contractDate = String(agency.contractDate ?? "");
        return {
          recordRef: String(record.refCode ?? "").trim(),
          ref: String(agency.caseReferenceNumber ?? record.refCode ?? "").trim(),
          date: contractDate || String(record.updatedAt ?? record.createdAt ?? ""),
          employer: String(emp.name ?? ""),
          employerNationality: String(emp.nationality ?? ""),
          spouse: String(sp.name ?? ""),
          spouseNationality: String(sp.nationality ?? ""),
          maid: String(maid.name ?? ""),
          maidNationality: String(maid.nationality ?? ""),
          maidPhoto: getPrimaryPhoto(maid),
        };
      });

      setEmployers(sortByRefDesc(rows.filter((r) => r.recordRef)));
      setTotalResults(Number(data.total ?? 0));
      setEmployerCounts(data.counts ?? null);
    } catch (error) {
      if (signal?.aborted) return;
      setLoadError(
        error instanceof Error ? error.message : "Failed to load employers",
      );
    } finally {
      if (!signal?.aborted) setIsLoading(false);
    }
  }, [page, searchTerm]);

  useEffect(() => {
    const controller = new AbortController();
    const timer = window.setTimeout(() => void loadEmployers(controller.signal), searchTerm.trim() ? 250 : 0);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [loadEmployers, searchTerm]);

  /* ── Duplicate ── */
  const handleDuplicate = async () => {
    if (isMutating) return;
    const refs = Array.from(selected);
    if (refs.length === 0) return;
    try {
      setIsMutating(true);
      for (const ref of refs) {
        // ── 1. Fetch the existing record ──────────────────────────────────
        let getJson: Record<string, unknown>;
        try {
          const getRes = await fetch(`/api/employers/${encodeURIComponent(ref)}`, { headers: { ...getAgencyAdminAuthHeaders() } });
          const text = await getRes.text();
          try {
            getJson = JSON.parse(text) as Record<string, unknown>;
          } catch {
            throw new Error(`Server returned non-JSON for ${ref}: ${text.slice(0, 120)}`);
          }
          if (!getRes.ok) {
            throw new Error(
              (getJson.error as string) || `GET /api/employers/${ref} → ${getRes.status}`,
            );
          }
        } catch (err) {
          throw err instanceof Error ? err : new Error(String(err));
        }

        // ── 2. Unwrap the record — handle both {employer:{…}} and flat shapes ─
        // Some APIs wrap under `data`, `record`, or `employer`; others return
        // the fields at the root level.
        const record =
          (getJson.employer as Record<string, unknown> | undefined) ??
          (getJson.record  as Record<string, unknown> | undefined) ??
          (getJson.data    as Record<string, unknown> | undefined) ??
          getJson;

        if (!record || typeof record !== "object") {
          throw new Error(`Unexpected response shape for ${ref}: ${JSON.stringify(getJson).slice(0, 200)}`);
        }

        const payload = {
          refCode: null,            // let the server assign a new ref
          maid:          (record.maid          as Record<string, unknown>) ?? {},
          agency:        (record.agency        as Record<string, unknown>) ?? {},
          employer:      (record.employer      as Record<string, unknown>) ?? {},
          spouse:        (record.spouse        as Record<string, unknown>) ?? {},
          familyMembers: (record.familyMembers as Array<Record<string, unknown>>) ?? [],
          documents:     (record.documents     as Array<Record<string, unknown>>) ?? [],
        };

        // ── 3. POST the duplicate ─────────────────────────────────────────
        let postJson: Record<string, unknown>;
        try {
          const postRes = await fetch("/api/employers", {
            method: "POST",
            headers: { "Content-Type": "application/json", ...getAgencyAdminAuthHeaders() },
            body: JSON.stringify(payload),
          });
          const text = await postRes.text();
          try {
            postJson = JSON.parse(text) as Record<string, unknown>;
          } catch {
            throw new Error(`Server returned non-JSON on create: ${text.slice(0, 120)}`);
          }
          if (!postRes.ok) {
            throw new Error(
              (postJson.error as string) || `POST /api/employers → ${postRes.status}`,
            );
          }
        } catch (err) {
          throw err instanceof Error ? err : new Error(String(err));
        }
      }

      toast.success(
        `${refs.length} contract${refs.length === 1 ? "" : "s"} duplicated`,
      );
      setSelected(new Set());
      await loadEmployers();
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Failed to duplicate",
      );
    } finally {
      setIsMutating(false);
    }
  };

  /* ── Delete ── */
  const handleDelete = async () => {
    if (isMutating) return;
    const refs = Array.from(selected);
    if (refs.length === 0) return;
    setShowDeleteModal(false);
    try {
      setIsMutating(true);
      const response = await fetch("/api/employers", {
        method: "DELETE",
        headers: { "Content-Type": "application/json", ...getAgencyAdminAuthHeaders() },
        body: JSON.stringify({ refCodes: refs }),
      });
      const data = await readSafeJson<{ error?: string }>(response);
      if (!response.ok) throw new Error(data.error || "Failed to delete selected contracts");
      toast.success(
        `${refs.length} contract${refs.length === 1 ? "" : "s"} deleted`,
      );
      const deletedRefs = new Set(refs);
      setEmployers((current) => current.filter((item) => !deletedRefs.has(item.recordRef)));
      setSelected(new Set());
      await loadEmployers();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed to delete");
    } finally {
      setIsMutating(false);
    }
  };

  /* ── Page numbers ── */
  const pageNumbers = useMemo(() => {
    if (totalPages <= 7)
      return Array.from({ length: totalPages }, (_, i) => i + 1);
    const pages: (number | "...")[] = [];
    for (let i = 1; i <= totalPages; i++) {
      if (
        i === 1 ||
        i === totalPages ||
        (i >= currentPage - 2 && i <= currentPage + 2)
      ) {
        pages.push(i);
      } else if (pages[pages.length - 1] !== "...") {
        pages.push("...");
      }
    }
    return pages;
  }, [totalPages, currentPage]);

  const paginationControls = (position: "top" | "bottom") => totalPages > 1 ? (
    <div className={`flex flex-wrap items-center justify-between gap-3 bg-gray-50/50 px-5 py-3.5 ${position === "top" ? "border-b" : "border-t"} border-gray-100`}>
      <button
        disabled={currentPage <= 1}
        onClick={() => setPage((p) => Math.max(1, p - 1))}
        className="inline-flex items-center gap-1.5 rounded-xl border border-gray-200 bg-white px-4 py-2 text-[14px] font-semibold text-gray-700 hover:border-emerald-300 hover:text-emerald-700 disabled:opacity-40 disabled:cursor-default transition-all"
      >
        <ChevronLeft className="h-4 w-4" /> Previous
      </button>

      <div className="flex items-center justify-center gap-1.5 flex-wrap">
        {pageNumbers.map((p, idx) =>
          p === "..." ? (
            <span
              key={`e-${idx}`}
              className="px-1 text-[14px] text-gray-400 font-medium"
            >
              …
            </span>
          ) : (
            <button
              key={p}
              onClick={() => setPage(p)}
              aria-current={p === currentPage ? "page" : undefined}
              className={`flex h-9 w-9 items-center justify-center rounded-xl text-[14px] font-bold transition-all ${
                p === currentPage
                  ? "bg-emerald-600 text-white shadow-sm"
                  : "bg-white border border-gray-200 text-gray-600 hover:border-emerald-300 hover:text-emerald-700"
              }`}
            >
              {p}
            </button>
          ),
        )}
      </div>

      <div className="flex items-center gap-2">
        <button
          disabled={currentPage >= totalPages}
          onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
          className="inline-flex items-center gap-1.5 rounded-xl border border-gray-200 bg-white px-4 py-2 text-[14px] font-semibold text-gray-700 hover:border-emerald-300 hover:text-emerald-700 disabled:opacity-40 disabled:cursor-default transition-all"
        >
          Next <ChevronRight className="h-4 w-4" />
        </button>
        <button
          disabled={currentPage >= totalPages}
          onClick={() => setPage(totalPages)}
          className="inline-flex items-center gap-1.5 rounded-xl border border-gray-200 bg-white px-3 py-2 text-[14px] font-semibold text-gray-700 hover:border-emerald-300 hover:text-emerald-700 disabled:opacity-40 disabled:cursor-default transition-all"
          title="Last page"
        >
          Last <ChevronsRight className="h-4 w-4" />
        </button>
      </div>
    </div>
  ) : null;

  const refreshAfterCreate = async () => {
    setSelected(new Set());
    if (page !== 1) {
      setPage(1);
      return;
    }
    await loadEmployers();
  };

  const allSelected =
    paginatedEmployers.length > 0 &&
    paginatedEmployers.every((e) => selected.has(e.recordRef));

  return (
    <>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;600;700;800&display=swap');
        .ec-root, .ec-root * { font-family: 'Inter', sans-serif; }
        @keyframes ecFadeUp {
          from { opacity: 0; transform: translateY(8px); }
          to   { opacity: 1; transform: translateY(0); }
        }
        .ec-row-enter { animation: ecFadeUp 0.28s cubic-bezier(0.16,1,0.3,1) both; }
        .ec-row-hover:hover { background: linear-gradient(135deg, #f0fdf9 0%, #f8faff 100%); }
      `}</style>

      {showDeleteModal && (
        <ConfirmModal
          count={selected.size}
          onConfirm={() => void handleDelete()}
          onCancel={() => setShowDeleteModal(false)}
        />
      )}
      <BulkContractPdfImport
        open={showBulkImport}
        onClose={() => setShowBulkImport(false)}
        existingReferences={employers.map((employer) => employer.ref)}
        onCreated={refreshAfterCreate}
      />

      <div className="ec-root space-y-5">

        {/* ── Page header ── */}
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-center gap-4">
            <div
              className="flex items-center justify-center rounded-2xl bg-gradient-to-br from-emerald-500 to-teal-600 shadow-lg"
              style={{ height: 52, width: 52 }}
            >
              <FileText className="h-6 w-6 text-white" />
            </div>
            <div>
              <h2 className="text-[22px] font-bold leading-tight text-gray-900">
                Employment Contracts
              </h2>
              <p className="text-[14px] text-gray-500 font-medium mt-0.5">
                Manage contracts &amp; employment forms
              </p>
            </div>
          </div>

          {/* Summary pills */}
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="flex items-center gap-2 rounded-2xl bg-emerald-50 border border-emerald-100 px-4 py-2">
              <div className="h-2.5 w-2.5 rounded-full bg-emerald-500" />
              <span className="text-[15px] font-bold text-emerald-800">
                {employerCounts ? totalResults : isLoading ? "…" : "—"}
              </span>
              <span className="text-[13px] text-emerald-700 font-medium">
                {searchTerm ? "matching" : "total"}
              </span>
            </div>
            {searchTerm && (
              <div className="flex items-center gap-2 rounded-2xl bg-gray-100 border border-gray-200 px-4 py-2">
                <span className="text-[13px] text-gray-500 font-medium">of</span>
                <span className="text-[15px] font-bold text-gray-800">
                  {employerCounts?.total ?? "—"}
                </span>
                <span className="text-[13px] text-gray-500 font-medium">total</span>
              </div>
            )}
            {selected.size > 0 && (
              <div className="flex items-center gap-2 rounded-2xl bg-violet-50 border border-violet-200 px-4 py-2">
                <span className="text-[15px] font-bold text-violet-800">
                  {selected.size}
                </span>
                <span className="text-[13px] text-violet-700 font-medium">
                  selected
                </span>
              </div>
            )}
          </div>
        </div>

        {/* ── Stat strip ── */}
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {[
            {
              label: "Total Contracts",
      value: employerCounts?.total ?? (isLoading ? "…" : "—"),
              color: "text-emerald-700",
              bg: "bg-emerald-50 border-emerald-100",
              icon: <FileText className="h-5 w-5 text-emerald-600" />,
            },
            {
              label: "Employers",
      value: employerCounts?.employers ?? (isLoading ? "…" : "—"),
              color: "text-sky-700",
              bg: "bg-sky-50 border-sky-100",
              icon: <User className="h-5 w-5 text-sky-600" />,
            },
            {
              label: "With Spouse",
      value: employerCounts?.spouses ?? (isLoading ? "…" : "—"),
              color: "text-violet-700",
              bg: "bg-violet-50 border-violet-100",
              icon: <Users className="h-5 w-5 text-violet-600" />,
            },
            {
              label: "Maids Placed",
      value: employerCounts?.maids ?? (isLoading ? "…" : "—"),
              color: "text-amber-700",
              bg: "bg-amber-50 border-amber-100",
              icon: <Star className="h-5 w-5 text-amber-500" />,
            },
          ].map((s) => (
            <div
              key={s.label}
              className={`rounded-2xl border px-4 py-3.5 ${s.bg} flex items-center gap-3`}
            >
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white shadow-sm">
                {s.icon}
              </div>
              <div>
                <p className={`text-[24px] font-bold leading-none ${s.color}`}>
                  {s.value}
                </p>
                <p className="mt-1 text-[12px] font-semibold text-gray-500">
                  {s.label}
                </p>
              </div>
            </div>
          ))}
        </div>

        {/* ── Main card ── */}
        <div className="rounded-2xl border border-gray-200 bg-white shadow-sm overflow-hidden">

          {/* Toolbar */}
          <div className="border-b border-gray-100 bg-gray-50/60 px-5 py-4 space-y-3">
            <div className="flex flex-wrap gap-2.5">
              <button
                onClick={() =>
                  router.push(adminPath("/employment-contracts/new"))
                }
                className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-5 py-2.5 text-[14px] font-bold text-white shadow-sm hover:bg-emerald-700 active:scale-95 transition-all"
              >
                <Plus className="h-4 w-4" /> Add New Contract
              </button>
              <button
                disabled={isLoading || isMutating}
                onClick={() => setShowBulkImport(true)}
                className="inline-flex items-center gap-2 rounded-xl border border-sky-200 bg-sky-50 px-5 py-2.5 text-[14px] font-bold text-sky-700 shadow-sm hover:bg-sky-100 disabled:cursor-not-allowed disabled:opacity-40 transition-all"
              >
                <Upload className="h-4 w-4" /> Bulk Import PDFs
              </button>
              <button
                disabled={selected.size === 0 || isMutating}
                onClick={() => void handleDuplicate()}
                className="inline-flex items-center gap-2 rounded-xl border border-sky-200 bg-sky-50 px-5 py-2.5 text-[14px] font-bold text-sky-700 hover:bg-sky-100 disabled:opacity-40 disabled:cursor-default active:scale-95 transition-all"
              >
                <Copy className="h-4 w-4" /> Duplicate
                {selected.size > 0 && (
                  <span className="ml-0.5 rounded-full bg-sky-200 px-2 py-0.5 text-[12px]">
                    {selected.size}
                  </span>
                )}
              </button>
              <button
                disabled={selected.size === 0 || isMutating}
                onClick={() => setShowDeleteModal(true)}
                className="inline-flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-5 py-2.5 text-[14px] font-bold text-red-700 hover:bg-red-100 disabled:opacity-40 disabled:cursor-default active:scale-95 transition-all"
              >
                <Trash2 className="h-4 w-4" /> Delete
                {selected.size > 0 && (
                  <span className="ml-0.5 rounded-full bg-red-200 px-2 py-0.5 text-[12px]">
                    {selected.size}
                  </span>
                )}
              </button>
            </div>

            <p className="text-[16px] text-gray-800 leading-relaxed">
              Click{" "}
              <span className="font-bold text-emerald-700">Add New Contract</span>{" "}
              for a blank form, click a row to{" "}
              <span className="font-bold text-gray-700">view or edit</span> it,
              or check the boxes to{" "}
              <span className="font-bold text-sky-700">duplicate</span> /
              <span className="font-bold text-red-600"> delete</span> selected
              records.
            </p>

            {/* Search */}
            <div className="relative max-w-lg">
              <Search
                className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none"
                style={{ height: 18, width: 18 }}
              />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Search by name, ref number, spouse, or maid…"
                className="h-11 w-full rounded-xl border border-gray-200 bg-white pl-10 pr-10 text-[16px] text-gray-900 outline-none placeholder:text-gray-700 focus:border-emerald-400 focus:ring-2 focus:ring-emerald-100 transition-all"
              />
              {searchTerm && (
                <button
                  type="button"
                  onClick={() => setSearchTerm("")}
                  className="absolute right-3 top-1/2 -translate-y-1/2 flex h-6 w-6 items-center justify-center rounded-full bg-gray-200 text-gray-500 hover:bg-gray-300 transition-colors"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </div>

          {paginationControls("top")}

          {/* ── Table header — uses the SAME GRID_COLS as data rows ── */}
          {!isLoading && !loadError && paginatedEmployers.length > 0 && (
            <div
              className={`grid items-center gap-3 border-b border-gray-100 bg-gray-50 ${ROW_PX} py-2.5`}
              style={{ gridTemplateColumns: GRID_COLS }}
            >
              <p className="text-[16px] font-bold uppercase tracking-wider text-gray-700">
                Ref #
              </p>
              <p className="text-[16px] font-bold uppercase tracking-wider text-gray-700">
                Date
              </p>
              <p className="text-[16px] font-bold uppercase tracking-wider text-gray-700">
                Employer
              </p>
              <p className="text-[16px] font-bold uppercase tracking-wider text-gray-700">
                Spouse
              </p>
              <p className="text-[16px] font-bold uppercase tracking-wider text-gray-700">
                Maid
              </p>
              {/* Checkbox toggle-all — aligned with data-row checkboxes */}
              <button
                onClick={toggleAll}
                className="flex items-center justify-center text-gray-400 hover:text-emerald-600 transition-colors"
                title={allSelected ? "Deselect all" : "Select all on this page"}
              >
                {allSelected ? (
                  <CheckSquare className="h-5 w-5 text-emerald-600" />
                ) : (
                  <Square className="h-5 w-5" />
                )}
              </button>
            </div>
          )}

          {/* ── List body ── */}
          <div className="divide-y divide-gray-100 py-2">
            {isLoading ? (
              <div className="space-y-1 py-2">
                {Array.from({ length: 5 }).map((_, i) => (
                  <SkeletonRow key={i} />
                ))}
              </div>
            ) : loadError ? (
              <div className="flex flex-col items-center justify-center py-14 text-center">
                <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-red-100">
                  <AlertTriangle className="h-6 w-6 text-red-500" />
                </div>
                <p className="text-[16px] font-bold text-red-600">{loadError}</p>
                <button
                  onClick={() => void loadEmployers()}
                  className="mt-4 rounded-xl bg-red-600 px-5 py-2 text-[14px] font-semibold text-white hover:bg-red-700 transition-colors"
                >
                  Try Again
                </button>
              </div>
            ) : paginatedEmployers.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-14 text-center">
                <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-gray-100">
                  <FileText className="h-6 w-6 text-gray-400" />
                </div>
                <p className="text-[17px] font-bold text-gray-700">
                  No contracts found
                </p>
                <p className="mt-1.5 text-[14px] text-gray-400 max-w-[240px] leading-relaxed">
                  {searchTerm
                    ? "Try a different search term."
                    : "Add your first employment contract to get started."}
                </p>
                {searchTerm && (
                  <button
                    onClick={() => setSearchTerm("")}
                    className="mt-4 rounded-xl bg-emerald-600 px-5 py-2 text-[14px] font-semibold text-white hover:bg-emerald-700 transition-colors"
                  >
                    Clear search
                  </button>
                )}
              </div>
            ) : (
              paginatedEmployers.map((emp, i) => {
                const isSelected = selected.has(emp.recordRef);
                return (
                  <div
                    key={emp.recordRef}
                    className={`ec-row-enter ec-row-hover group grid cursor-pointer items-center gap-3 rounded-xl ${ROW_PX} py-3 transition-all ${
                      isSelected
                        ? "bg-emerald-50 border border-emerald-200"
                        : "border border-transparent"
                    }`}
                    style={{
                      // ← Same constant used in the header
                      gridTemplateColumns: GRID_COLS,
                      animationDelay: `${i * 0.035}s`,
                    }}
                    onClick={() =>
                      router.push(
                        adminPath(
                          `/employment-contracts/${encodeURIComponent(emp.recordRef)}`,
                        ),
                      )
                    }
                  >
                    {/* Col 1 — Ref */}
                    <div>
                      <span className="inline-block rounded-lg bg-gray-100 px-2.5 py-1 text-[16px] font-bold text-gray-800 font-mono">
                        {emp.ref}
                      </span>
                    </div>

                    {/* Col 2 — Date */}
                    <p className="text-[16px] font-semibold text-gray-700 truncate">
                      {emp.date || "—"}
                    </p>

                    {/* Col 3 — Employer */}
                    <div className="min-w-0 flex items-center gap-2.5">
                      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-sky-100 text-sky-700 font-bold text-[12px]">
                        {emp.employer
                          .split(" ")
                          .slice(0, 2)
                          .map((w) => w[0])
                          .join("")
                          .toUpperCase() || "?"}
                      </div>
                      <p className="text-[16px] font-bold text-gray-900 truncate leading-snug">
                        {emp.employer || "—"}
                      </p>
                    </div>

                    {/* Col 4 — Spouse */}
                    <div className="min-w-0 flex items-center gap-2">
                      {emp.spouse ? (
                        <>
                          <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-violet-100 text-violet-700 font-bold text-[11px]">
                            {emp.spouse
                              .split(" ")
                              .slice(0, 2)
                              .map((w) => w[0])
                              .join("")
                              .toUpperCase()}
                          </div>
                          <p className="text-[16px] font-semibold text-gray-900 truncate">
                            {emp.spouse}
                          </p>
                        </>
                      ) : (
                        <p className="text-[16px] text-gray-500 font-medium">—</p>
                      )}
                    </div>

                    {/* Col 5 — Maid */}
                    <div className="min-w-0 flex items-center gap-2">
                      {emp.maid ? (
                        <>
                          <MaidAvatar name={emp.maid} photo={emp.maidPhoto} />
                          <div className="min-w-0 flex-1">
                            <p className="text-[16px] font-bold text-emerald-900 truncate leading-snug">
                              {emp.maid}
                            </p>
                            {emp.maidNationality && (
                              <p className="text-[16px] text-gray-700 font-medium truncate">
                                {emp.maidNationality}
                              </p>
                            )}
                          </div>
                        </>
                      ) : (
                        <p className="text-[16px] text-gray-500 font-medium">—</p>
                      )}
                    </div>

                    {/* Col 6 — Checkbox */}
                    <div
                      className="flex justify-center"
                      onClick={(e) => {
                        e.stopPropagation();
                        toggleSelect(emp.recordRef);
                      }}
                    >
                      {isSelected ? (
                        <CheckSquare className="h-5 w-5 text-emerald-600" />
                      ) : (
                        <Square className="h-5 w-5 text-gray-300 group-hover:text-gray-400 transition-colors" />
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {/* ── Pagination ── */}
          {paginationControls("bottom")}
        </div>

        {/* Results count footer */}
        {!isLoading && paginatedEmployers.length > 0 && (
          <p className="text-center text-[13px] text-gray-400 font-medium">
            Showing{" "}
            <span className="font-bold text-gray-700">
              {(currentPage - 1) * PAGE_SIZE + 1}–
              {Math.min(currentPage * PAGE_SIZE, totalResults)}
            </span>{" "}
            of{" "}
            <span className="font-bold text-gray-700">
              {totalResults}
            </span>{" "}
            contracts
          </p>
        )}
      </div>
    </>
  );
};

export default EmploymentContracts;
