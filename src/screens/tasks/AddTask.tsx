import { Navigate, useSearchParams } from 'react-router-dom';

/** v1.24 (NCC#425): the task form is a sheet over the task list now. This
 *  route stays for old links (notifications, shortcuts) and forwards there. */
export default function AddTask() {
  const [params] = useSearchParams();
  return <Navigate to={`/tasks?task=${encodeURIComponent(params.get('id') ?? 'new')}`} replace />;
}
