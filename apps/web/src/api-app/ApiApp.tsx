/** Route tree for api mode (Staging/Production). Loaded only when VITE_DATA_MODE=api; the Demo never loads it. */
import { Navigate, Route, Routes } from 'react-router-dom';
import { Empty } from '../components/ui/primitives';
import { ApiShell } from './ApiShell';
import { LoginPage, WorkspacesPage } from './AuthPages';
import { LeadApiDetail, LeadsApiPage } from './LeadsApi';
import { NotFound } from '../pages/entry/NotFound';

export default function ApiApp() {
  return (
    <Routes>
      <Route path="/" element={<Navigate to="/app/crm/leads" replace />} />
      <Route path="/login" element={<LoginPage />} />
      <Route path="/workspaces" element={<WorkspacesPage />} />
      <Route path="/demo" element={<Navigate to="/login" replace />} />
      <Route path="/app" element={<ApiShell />}>
        <Route index element={<Navigate to="/app/crm/leads" replace />} />
        <Route path="crm/leads" element={<LeadsApiPage />} />
        <Route path="crm/leads/:id" element={<LeadApiDetail />} />
        <Route path="*" element={<div className="card"><Empty icon="layers" title="Phân hệ này chưa được bật trong môi trường này" body="Các phân hệ được mở dần khi kết nối dữ liệu thật hoàn tất." /></div>} />
      </Route>
      <Route path="*" element={<NotFound />} />
    </Routes>
  );
}
