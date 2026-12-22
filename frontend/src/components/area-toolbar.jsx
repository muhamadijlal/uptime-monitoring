import { SearchIcon } from 'lucide-react';
import { PAGE_SIZES, STATUS_FILTERS, pageNumbers } from '../lib/area-filter.js';
import { SelectCombobox } from './select-combobox.jsx';
import { InputGroup, InputGroupAddon, InputGroupInput } from '@/components/ui/input-group';
import {
  Pagination as PaginationRoot,
  PaginationContent,
  PaginationEllipsis,
  PaginationItem,
  PaginationLink,
  PaginationNext,
  PaginationPrevious,
} from '@/components/ui/pagination';

const PAGE_SIZE_OPTIONS = PAGE_SIZES.map((size) => ({ value: size, label: `${size} per halaman` }));

/** Search box and status filter for the area list. */
export function AreaToolbar({ query, onQueryChange, status, onStatusChange, counts }) {
  const options = STATUS_FILTERS.map((option) => ({
    ...option,
    label: `${option.label} (${counts[option.value]})`,
  }));
  return (
    <div className="mt-5 flex flex-wrap items-center justify-between gap-x-8 gap-y-3">
      <InputGroup className="min-w-[240px] flex-[0_1_340px]">
        <InputGroupAddon>
          <SearchIcon />
        </InputGroupAddon>
        <InputGroupInput
          type="search"
          aria-label="Cari area"
          value={query}
          onChange={(event) => onQueryChange(event.target.value)}
          placeholder="Cari nama, #nomor, atau IP area"
        />
      </InputGroup>
      <SelectCombobox
        label="Filter status"
        options={options}
        value={status}
        onChange={onStatusChange}
        className="w-[210px]"
      />
    </div>
  );
}

/** Page numbers, how many areas are shown, and the page size. */
export function Pagination({ view, pageSize, onPageChange, onPageSizeChange }) {
  if (view.total === 0) return null;
  const go = (page) => (event) => {
    event.preventDefault();
    onPageChange(page);
  };
  return (
    <div className="mt-3 flex flex-wrap items-center justify-between gap-x-6 gap-y-3 text-mute">
      <span className="tabular-nums">
        Menampilkan {view.from} sampai {view.to} dari {view.total} area
      </span>
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
        <SelectCombobox
          label="Area per halaman"
          options={PAGE_SIZE_OPTIONS}
          value={pageSize}
          onChange={onPageSizeChange}
          className="w-[190px]"
        />
        <PaginationRoot className="mx-0 w-auto">
          <PaginationContent>
            <PaginationItem>
              <PaginationPrevious
                href="#"
                text="Sebelumnya"
                aria-label="Halaman sebelumnya"
                aria-disabled={view.page <= 1}
                className={view.page <= 1 ? 'pointer-events-none opacity-50' : ''}
                onClick={go(view.page - 1)}
              />
            </PaginationItem>
            {pageNumbers(view.page, view.pageCount).map((number, index) => (
              <PaginationItem key={number === 'gap' ? `gap-${index}` : number}>
                {number === 'gap' ? (
                  <PaginationEllipsis />
                ) : (
                  <PaginationLink
                    href="#"
                    isActive={number === view.page}
                    aria-label={`Halaman ${number}`}
                    onClick={go(number)}
                  >
                    {number}
                  </PaginationLink>
                )}
              </PaginationItem>
            ))}
            <PaginationItem>
              <PaginationNext
                href="#"
                text="Berikutnya"
                aria-label="Halaman berikutnya"
                aria-disabled={view.page >= view.pageCount}
                className={view.page >= view.pageCount ? 'pointer-events-none opacity-50' : ''}
                onClick={go(view.page + 1)}
              />
            </PaginationItem>
          </PaginationContent>
        </PaginationRoot>
      </div>
    </div>
  );
}
