/** Route tree for api mode (Staging/Production) and api-mock (UI dev/QA). The Demo never loads it. */
import { Navigate, Route, Routes } from 'react-router-dom';
import { ApiShell, RequireModule, WorkspaceHome } from './ApiShell';
import { ForgotPasswordPage, InvitePage, LoginPage, ResetPasswordPage, SignupPage, VerifyEmailPage, WorkspacesPage } from './AuthPages';
import { OnboardingPage } from './Onboarding';
import { SsoCallbackPage, SsoSimulatorPage } from './Sso';
import { DATA_MODE } from '../services/data/mode';
import { mockSsoAuthorize, SSO_IDENTITIES } from '../services/data/mock/platform';
import { AdminModulesPage } from './AdminModules';
import { LeadApiDetail, LeadsApiPage } from './LeadsApi';
import { NotFoundState } from './states';
import { NotFound } from '../pages/entry/NotFound';

export default function ApiApp() {
  return (
    <Routes>
      <Route path="/" element={<Navigate to="/app" replace />} />
      <Route path="/login" element={<LoginPage />} />
      <Route path="/signup" element={<SignupPage />} />
      <Route path="/verify-email" element={<VerifyEmailPage />} />
      <Route path="/forgot-password" element={<ForgotPasswordPage />} />
      <Route path="/reset-password" element={<ResetPasswordPage />} />
      <Route path="/invite/:token" element={<InvitePage />} />
      <Route path="/auth/callback" element={<SsoCallbackPage />} />
      {DATA_MODE === 'api-mock' && <Route path="/auth/sso-sim/:provider" element={<SsoSimulatorPage identities={SSO_IDENTITIES} authorize={mockSsoAuthorize} />} />}
      <Route path="/onboarding" element={<OnboardingPage />} />
      <Route path="/workspaces" element={<WorkspacesPage />} />
      <Route path="/demo" element={<Navigate to="/login" replace />} />
      <Route path="/app" element={<ApiShell />}>
        <Route index element={<WorkspaceHome />} />
        <Route path="crm/leads" element={<RequireModule m="crm"><LeadsApiPage /></RequireModule>} />
        <Route path="crm/leads/:id" element={<RequireModule m="crm"><LeadApiDetail /></RequireModule>} />
        <Route path="crm/*" element={<RequireModule m="crm"><NotFoundState /></RequireModule>} />
        <Route path="sales/*" element={<RequireModule m="sales"><NotFoundState /></RequireModule>} />
        <Route path="care/*" element={<RequireModule m="care"><NotFoundState /></RequireModule>} />
        <Route path="admin/modules" element={<AdminModulesPage />} />
        <Route path="*" element={<NotFoundState />} />
      </Route>
      <Route path="*" element={<NotFound standalone />} />
    </Routes>
  );
}
