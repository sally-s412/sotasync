/** Route tree for api mode (Staging/Production) and api-mock (UI dev/QA). The Demo never loads it. */
import { Navigate, Route, Routes } from 'react-router-dom';
import { ApiShell, RequireModule, WorkspaceHome } from './ApiShell';
import { ForgotPasswordPage, InvitePage, LoginPage, ResetPasswordPage, SignupPage, VerifyEmailPage, WorkspacesPage } from './AuthPages';
import { OnboardingPage } from './Onboarding';
import { SsoCallbackPage, SsoSimulatorPage } from './Sso';
import { DATA_MODE } from '../services/data/mode';
import { mockSsoAuthorize, SSO_IDENTITIES } from '../services/data/mock/platform';
import { AdminModulesPage } from './AdminModules';
import { MembersApiPage } from './MembersApi';
import { ApprovalsApiPage } from './ApprovalsApi';
import { AttendanceApiPage, EmployeesApiPage, LeaveApiPage } from './HrApi';
import { LeadApiDetail, LeadsApiPage } from './LeadsApi';
import { NotFoundState } from './states';
import { SALES_SCREENS } from './modules';
import { CustomersApiPage } from './CustomersApi';
import { DevelopersApiPage, JobsApiPage } from './DevelopersApi';
import { AiApprovalsApiPage, AiSettingsApiPage } from './AiApi';
import { OutboxApiPage, SuppressionsApiPage } from './EmailApi';
import { SlaPolicyApiPage, TicketApiDetail, TicketsApiPage } from './CareApi';
import { ActivitiesApiPage, CustomerApiDetail, OpportunitiesApiPage, OpportunityApiDetail, ProductsApiPage } from './PipelineApi';
import { QuotationApiDetail, QuotationEditor, QuotationsApiPage } from './QuotationsApi';
import { InvoiceApiDetail, InvoicesApiPage, OrderApiDetail, OrdersApiPage } from './ReceivablesApi';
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
        {SALES_SCREENS && <>
          <Route path="crm/customers" element={<RequireModule m="crm"><CustomersApiPage /></RequireModule>} />
          <Route path="crm/customers/:id" element={<RequireModule m="crm"><CustomerApiDetail /></RequireModule>} />
          <Route path="crm/opportunities" element={<RequireModule m="crm"><OpportunitiesApiPage /></RequireModule>} />
          <Route path="crm/opportunities/:id" element={<RequireModule m="crm"><OpportunityApiDetail /></RequireModule>} />
          <Route path="crm/activities" element={<RequireModule m="crm"><ActivitiesApiPage /></RequireModule>} />
          <Route path="emails" element={<OutboxApiPage />} />
          <Route path="ai/approvals" element={<AiApprovalsApiPage />} />
          <Route path="admin/ai" element={<AiSettingsApiPage />} />
          <Route path="admin/developers" element={<DevelopersApiPage />} />
          <Route path="admin/jobs" element={<JobsApiPage />} />
          <Route path="admin/email-suppressions" element={<SuppressionsApiPage />} />
          <Route path="care" element={<Navigate to="/app/care/tickets" replace />} />
          <Route path="care/tickets" element={<RequireModule m="care"><TicketsApiPage /></RequireModule>} />
          <Route path="care/tickets/:id" element={<RequireModule m="care"><TicketApiDetail /></RequireModule>} />
          <Route path="care/sla" element={<RequireModule m="care"><SlaPolicyApiPage /></RequireModule>} />
          <Route path="sales/products" element={<RequireModule m="sales"><ProductsApiPage /></RequireModule>} />
          <Route path="sales/quotations" element={<RequireModule m="sales"><QuotationsApiPage /></RequireModule>} />
          <Route path="sales/quotations/new" element={<RequireModule m="sales"><QuotationEditor /></RequireModule>} />
          <Route path="sales/quotations/:id" element={<RequireModule m="sales"><QuotationApiDetail /></RequireModule>} />
          <Route path="sales/quotations/:id/edit" element={<RequireModule m="sales"><QuotationEditor /></RequireModule>} />
          <Route path="sales/orders" element={<RequireModule m="sales"><OrdersApiPage /></RequireModule>} />
          <Route path="sales/orders/:id" element={<RequireModule m="sales"><OrderApiDetail /></RequireModule>} />
          <Route path="sales/invoices" element={<RequireModule m="sales"><InvoicesApiPage /></RequireModule>} />
          <Route path="sales/invoices/:id" element={<RequireModule m="sales"><InvoiceApiDetail /></RequireModule>} />
        </>}
        <Route path="crm/*" element={<RequireModule m="crm"><NotFoundState /></RequireModule>} />
        <Route path="sales/*" element={<RequireModule m="sales"><NotFoundState /></RequireModule>} />
        <Route path="care/*" element={<RequireModule m="care"><NotFoundState /></RequireModule>} />
        <Route path="admin/modules" element={<AdminModulesPage />} />
        <Route path="admin/members" element={<MembersApiPage />} />
        {SALES_SCREENS && <Route path="approvals" element={<ApprovalsApiPage />} />}
        {SALES_SCREENS && <>
          <Route path="hr/attendance" element={<RequireModule m="hrm"><AttendanceApiPage /></RequireModule>} />
          <Route path="hr/leave" element={<RequireModule m="hrm"><LeaveApiPage /></RequireModule>} />
          <Route path="hr/employees" element={<RequireModule m="hrm"><EmployeesApiPage /></RequireModule>} />
        </>}
        <Route path="*" element={<NotFoundState />} />
      </Route>
      <Route path="*" element={<NotFound standalone />} />
    </Routes>
  );
}
