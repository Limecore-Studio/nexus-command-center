import { Navigate, useSearchParams } from 'react-router-dom';

/** v1.24 (NCC#425): the transaction form is a sheet over the Finance page now.
 *  This route stays for old links (shortcuts, Posted today, accounts). */
export default function AddTransaction() {
  const [params] = useSearchParams();
  return <Navigate to={`/finance?tx=${encodeURIComponent(params.get('id') ?? 'new')}`} replace />;
}
