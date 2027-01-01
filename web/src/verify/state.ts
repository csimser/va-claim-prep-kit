export type PageRef = {
  fileId: string;
  pageIndex: number;
};

export function pageKey(fileId: string, pageIndex: number): string {
  return `${fileId}:${pageIndex}`;
}

export function allPagesChecked(pages: PageRef[], checked: Set<string>): boolean {
  if (pages.length === 0) return false;
  return pages.every((page) => checked.has(pageKey(page.fileId, page.pageIndex)));
}

export function analysisUnlocked(pages: PageRef[], checked: Set<string>): boolean {
  return allPagesChecked(pages, checked);
}
