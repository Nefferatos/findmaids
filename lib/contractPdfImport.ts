export const MAX_CONTRACT_PDF_IMPORTS = 25;

export const validateContractPdfSelection = (
  files: ReadonlyArray<Pick<File, "type" | "name">>,
  remainingPdfImports: number,
): string | null => {
  if (files.length === 0) return "Choose at least one contract PDF to continue.";
  if (files.some((file) => file.type !== "application/pdf" && !file.name.toLowerCase().endsWith(".pdf"))) {
    return "Please choose PDF files only. Other file types aren't supported.";
  }
  if (files.length > remainingPdfImports) {
    return remainingPdfImports <= 0
      ? "This import allows up to 25 PDFs. Remove a file before adding more."
      : `This import allows up to 25 PDFs. You can add ${remainingPdfImports} more PDF${remainingPdfImports === 1 ? "" : "s"}; choose ${remainingPdfImports} or fewer.`;
  }
  return null;
};
