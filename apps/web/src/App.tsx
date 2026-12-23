import { BrowserRouter, HashRouter, Navigate, Route, Routes, useLocation, useParams } from 'react-router-dom';
import { Suspense, lazy, useEffect, type ReactElement } from 'react';
import { USES_API_APP } from './services/data/mode';
import type { Permission } from './domain/types';
import { ThemeProvider } from './design-system/theme';
import { I18nProvider } from './i18n';
import { useDb } from './services/store';
import { LandingPage } from './pages/landing/LandingPage';
import { DemoEntry } from './pages/entry/DemoEntry';
import { NotFound } from './pages/entry/NotFound';
import { AppShell, Guard } from './app/AppShell';
import { ActivitiesPage, CalendarPage } from './features/crm/activities';
import { LeadDetail, LeadsPage } from './features/crm/leads';
import { AccountsPage, ContactDetail, ContactsPage, Customer360 } from './features/crm/accounts';
import { CrmReports, OpportunitiesPage, OpportunityDetail } from './features/crm/opportunities';
import { ApprovalDetail, ApprovalsPage, ProductsPage, QuoteBuilder, QuoteDetail, QuotesPage } from './features/erp/quotes';
import { InvoiceDetail, OrderDetail, OrdersPage, PaymentsPage, ReceivablesPage, TicketDetail, TicketsPage } from './features/erp/finance';
import { ExecutiveDash, FinanceDash, OperationsDash, PersonalHome, SalesDash } from './features/dashboard/dashboards';
import { AiHistory, AiSettingsPage, AssistantPage, AutomationsPage, ComposePage, Outbox, ReviewQueue } from './features/ai/ai';
import { DepartmentsPage, EmployeeDetail, EmployeesPage, HrmOverview, LeavePage, OrgChart } from './features/hrm/hrm';
import { ApplicationDetail, ApplicationsPage, CounselorWorkspace, EduDashboard, EduReports, FollowUps, InquiriesPage, InquiryDetail, PipelinePage, ProgramsPage } from './features/education/edu';
import { AiRunDetail, AiRunsPage, DevelopersPage, SlaPage } from './features/platform/p2';
import { AdminSettings, AuditLog, IntegrationsPage, NotificationsPage, PreferencesPage, ProfilePage, RoleDetail, RolesPage, TenantPage, UsersPage } from './features/admin/admin';

function ScrollToTop() {
  const { pathname, hash } = useLocation();
  useEffect(() => { if (!hash) window.scrollTo(0, 0); }, [pathname, hash]);
  return null;
}
function AppIndex() {
  const d = useDb();
  return d.workspace === 'education' ? <Navigate to="/app/edu/workspace" replace /> : <PersonalHome />;
}
/** Old prototype deep links (/#/app/...) and renamed routes keep working. */
function LegacyRedirect({ to }: { to: (p: Record<string, string | undefined>) => string }) {
  return <Navigate to={to(useParams())} replace />;
}
function HashRedirect() {
  const { hash } = useLocation();
  if (hash.startsWith('#/')) return <Navigate to={hash.slice(1)} replace />;
  return null;
}
const g = (perm: Permission, el: ReactElement) => <Guard perm={perm}>{el}</Guard>;
/** Staging/Production route tree (real API). Code-split so the Demo bundle never loads it. */
const ApiApp = lazy(() => import('./api-app/ApiApp'));
/** Hash routing only for the static review preview (`VITE_ROUTER=hash`, api-mock); every deployed build uses paths. */
const Router = import.meta.env.VITE_ROUTER === 'hash' ? HashRouter : BrowserRouter;

export function App() {
  return (
    <ThemeProvider>
      <I18nProvider>
        <Router>
          <ScrollToTop />
          {USES_API_APP ? <Suspense fallback={null}><ApiApp /></Suspense> : <>
          <HashRedirect />
          <Routes>
            <Route path="/" element={<LandingPage />} />
            <Route path="/demo" element={<DemoEntry />} />
            <Route path="/app" element={<AppShell />}>
              <Route index element={<AppIndex />} />
              <Route path="home" element={<Navigate to="/app" replace />} />
              <Route path="profile" element={<ProfilePage />} />
              <Route path="preferences" element={<PreferencesPage />} />
              <Route path="notifications" element={<NotificationsPage />} />

              <Route path="crm/leads" element={g('crm.view', <LeadsPage />)} />
              <Route path="crm/leads/:id" element={g('crm.view', <LeadDetail />)} />
              <Route path="crm/opportunities" element={g('crm.view', <OpportunitiesPage />)} />
              <Route path="crm/opportunities/:id" element={g('crm.view', <OpportunityDetail />)} />
              <Route path="crm/accounts" element={g('crm.view', <AccountsPage />)} />
              <Route path="crm/accounts/:id" element={g('crm.view', <Customer360 />)} />
              <Route path="crm/contacts" element={g('crm.view', <ContactsPage />)} />
              <Route path="crm/contacts/:id" element={g('crm.view', <ContactDetail />)} />
              <Route path="crm/activities" element={g('crm.view', <ActivitiesPage />)} />
              <Route path="crm/calendar" element={g('crm.view', <CalendarPage />)} />
              <Route path="crm/reports" element={g('crm.view', <CrmReports />)} />
              <Route path="crm/pipeline" element={<Navigate to="/app/crm/opportunities" replace />} />
              <Route path="crm/deals/:id" element={<LegacyRedirect to={(p) => `/app/crm/opportunities/${p.id}`} />} />
              <Route path="crm/customers/:id" element={<LegacyRedirect to={(p) => `/app/crm/accounts/${p.id}`} />} />

              <Route path="erp/products" element={g('erp.view', <ProductsPage />)} />
              <Route path="erp/quotes" element={g('erp.view', <QuotesPage />)} />
              <Route path="erp/quotes/new" element={g('erp.edit', <QuoteBuilder />)} />
              <Route path="erp/quotes/:id" element={g('erp.view', <QuoteDetail />)} />
              <Route path="erp/quotes/:id/edit" element={g('erp.edit', <QuoteBuilder />)} />
              <Route path="erp/approvals" element={g('erp.view', <ApprovalsPage />)} />
              <Route path="erp/approvals/:id" element={g('erp.view', <ApprovalDetail />)} />
              <Route path="erp/orders" element={g('erp.view', <OrdersPage />)} />
              <Route path="erp/orders/:id" element={g('erp.view', <OrderDetail />)} />
              <Route path="erp/receivables" element={g('erp.view', <ReceivablesPage />)} />
              <Route path="erp/receivables/:id" element={g('erp.view', <InvoiceDetail />)} />
              <Route path="erp/payments" element={g('erp.view', <PaymentsPage />)} />
              <Route path="erp/tickets" element={g('erp.view', <TicketsPage />)} />
              <Route path="erp/tickets/:id" element={g('erp.view', <TicketDetail />)} />
              <Route path="erp/sla" element={g('erp.view', <SlaPage />)} />
              <Route path="erp/care" element={<Navigate to="/app/erp/tickets" replace />} />

              <Route path="dash/executive" element={g('dash.exec', <ExecutiveDash />)} />
              <Route path="dash/sales" element={g('crm.view', <SalesDash />)} />
              <Route path="dash/finance" element={g('dash.finance', <FinanceDash />)} />
              <Route path="dash/operations" element={g('erp.view', <OperationsDash />)} />

              <Route path="hrm" element={g('hrm.view', <HrmOverview />)} />
              <Route path="hrm/employees" element={g('hrm.view', <EmployeesPage />)} />
              <Route path="hrm/employees/:id" element={g('hrm.view', <EmployeeDetail />)} />
              <Route path="hrm/departments" element={g('hrm.view', <DepartmentsPage />)} />
              <Route path="hrm/org" element={g('hrm.view', <OrgChart />)} />
              <Route path="hrm/leave" element={g('hrm.view', <LeavePage />)} />

              <Route path="ai" element={g('ai.use', <AssistantPage />)} />
              <Route path="ai/compose" element={g('ai.use', <ComposePage />)} />
              <Route path="ai/compose/:id" element={g('ai.use', <ComposePage />)} />
              <Route path="ai/review" element={g('ai.use', <ReviewQueue />)} />
              <Route path="ai/outbox" element={g('ai.use', <Outbox />)} />
              <Route path="ai/outbox/:id" element={<LegacyRedirect to={(p) => `/app/ai/compose/${p.id}`} />} />
              <Route path="ai/automations" element={g('ai.use', <AutomationsPage />)} />
              <Route path="ai/history" element={g('ai.use', <AiHistory />)} />
              <Route path="ai/settings" element={g('ai.settings', <AiSettingsPage />)} />
              <Route path="ai/runs" element={g('ai.use', <AiRunsPage />)} />
              <Route path="ai/runs/:id" element={g('ai.use', <AiRunDetail />)} />
              <Route path="ai/audit" element={<Navigate to="/app/ai/history" replace />} />
              <Route path="ai/email/:quoteId" element={<Navigate to="/app/ai/compose" replace />} />

              <Route path="edu/workspace" element={g('edu.view', <CounselorWorkspace />)} />
              <Route path="edu/inquiries" element={g('edu.view', <InquiriesPage />)} />
              <Route path="edu/inquiries/:id" element={g('edu.view', <InquiryDetail />)} />
              <Route path="edu/pipeline" element={g('edu.view', <PipelinePage />)} />
              <Route path="edu/applications" element={g('edu.view', <ApplicationsPage />)} />
              <Route path="edu/applications/:id" element={g('edu.view', <ApplicationDetail />)} />
              <Route path="edu/follow-ups" element={g('edu.view', <FollowUps />)} />
              <Route path="edu/programs" element={g('edu.view', <ProgramsPage />)} />
              <Route path="edu/dashboard" element={g('edu.view', <EduDashboard />)} />
              <Route path="edu/reports" element={g('edu.view', <EduReports />)} />

              <Route path="admin/tenant" element={g('admin.settings', <TenantPage />)} />
              <Route path="admin/users" element={g('admin.users', <UsersPage />)} />
              <Route path="admin/roles" element={g('admin.roles', <RolesPage />)} />
              <Route path="admin/roles/:id" element={g('admin.roles', <RoleDetail />)} />
              <Route path="admin/audit" element={g('admin.audit', <AuditLog />)} />
              <Route path="admin/integrations" element={g('admin.settings', <IntegrationsPage />)} />
              <Route path="admin/developers" element={g('admin.settings', <DevelopersPage />)} />
              <Route path="admin/settings" element={g('admin.settings', <AdminSettings />)} />
              <Route path="*" element={<NotFound />} />
            </Route>
            <Route path="*" element={<NotFound standalone />} />
          </Routes>
          </>}
        </Router>
      </I18nProvider>
    </ThemeProvider>
  );
}
