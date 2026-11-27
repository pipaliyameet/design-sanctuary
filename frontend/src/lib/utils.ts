import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/**
 * Generates compact pagination items showing first/last 3 pages near boundaries
 * and immediate neighbor pages around the active page with "..." ellipses in the middle.
 */
export function getPaginationPages(
  currentPage: number,
  totalPages: number,
): Array<number | "..."> {
  if (totalPages <= 7) {
    return Array.from({ length: totalPages }, (_, i) => i + 1);
  }

  const page = Math.min(Math.max(1, currentPage), totalPages);
  const pages = new Set<number>();

  if (page <= 3) {
    pages.add(1);
    pages.add(2);
    pages.add(3);
    if (page === 3) pages.add(4);
    pages.add(totalPages - 2);
    pages.add(totalPages - 1);
    pages.add(totalPages);
  } else if (page >= totalPages - 2) {
    pages.add(1);
    pages.add(2);
    pages.add(3);
    if (page === totalPages - 2) pages.add(totalPages - 3);
    pages.add(totalPages - 2);
    pages.add(totalPages - 1);
    pages.add(totalPages);
  } else {
    pages.add(1);
    pages.add(page - 1);
    pages.add(page);
    pages.add(page + 1);
    pages.add(totalPages);
  }

  const sorted = Array.from(pages)
    .filter((n) => n >= 1 && n <= totalPages)
    .sort((a, b) => a - b);

  const result: Array<number | "..."> = [];
  for (let i = 0; i < sorted.length; i++) {
    const num = sorted[i];
    if (i > 0) {
      const prev = sorted[i - 1];
      if (num - prev === 2) {
        result.push(prev + 1);
      } else if (num - prev > 2) {
        result.push("...");
      }
    }
    result.push(num);
  }

  return result;
}
