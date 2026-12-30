import { useState } from 'react';
import { PAGE_SIZES, countByStatus, filterAreas, paginate } from '../lib/area-filter.js';

/** Search, status filter and paging for a list of areas; the Core and SSE menus share it. */
export function useAreaList(areas) {
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('all');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(PAGE_SIZES[0]);
  const filtered = filterAreas(areas, { query, status });
  // A new filter or page size starts again from the first page.
  const restart = (setter) => (value) => {
    setter(value);
    setPage(1);
  };
  return {
    filtered,
    pageView: paginate(filtered, page, pageSize),
    toolbar: {
      query,
      onQueryChange: restart(setQuery),
      status,
      onStatusChange: restart(setStatus),
      counts: countByStatus(areas),
    },
    pagination: {
      noun: 'area',
      pageSizes: PAGE_SIZES,
      pageSize,
      onPageChange: setPage,
      onPageSizeChange: restart(setPageSize),
    },
  };
}
