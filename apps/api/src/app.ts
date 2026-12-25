import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import { Module, type INestApplication } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NextFunction, Request, Response } from 'express';
import { HealthController } from './modules/health.controller.js';
import { DocsController } from './modules/docs.controller.js';
import { CustomersController } from './modules/customers.controller.js';
import { ContactsController, CustomerTimelineController } from './modules/contacts.controller.js';
import { NotificationsController } from './modules/notifications.controller.js';
import { ImportsController } from './modules/imports.controller.js';
import { CommentsController } from './modules/comments.controller.js';
import { DocumentsController } from './modules/documents.controller.js';
import { HrCalendarController, HrHolidaysController } from './modules/hr-calendar.controller.js';
import { HrController, HrDepartmentsController, HrEmployeesController, HrLeaveController } from './modules/hrm.controller.js';
import { SsoController } from './modules/sso.controller.js';
import { AuthController, InvitationsController, MeController, WorkspaceSettingsController, WorkspacesController } from './modules/identity.controller.js';
import { InvoicesController, PaymentsController } from './modules/invoices.controller.js';
import { QuotationsController, SalesOrdersController } from './modules/quotations.controller.js';
import { LeadsController } from './modules/leads.controller.js';
import { ProblemFilter } from './platform/problem.js';

import { ProductsController } from './modules/products.controller.js';
import { ActivitiesController, OpportunitiesController } from './modules/pipeline.controller.js';
import { SlaPolicyController, TicketsController } from './modules/care.controller.js';
import { DashboardController } from './modules/dashboard.controller.js';
import { CronController, EmailSettingsController, EmailsController } from './modules/email.controller.js';
import { AiCallbackController, AiController, AiToolsController } from './modules/ai.controller.js';
import { IntegrationsController, WebhookCronController } from './modules/integrations.controller.js';
@Module({ controllers: [HealthController, DocsController, AuthController, SsoController, InvitationsController, WorkspacesController, WorkspaceSettingsController, MeController, LeadsController, CustomersController, CustomerTimelineController, ContactsController, QuotationsController, SalesOrdersController, InvoicesController, PaymentsController, ProductsController, OpportunitiesController, ActivitiesController, TicketsController, SlaPolicyController, DashboardController, EmailsController, EmailSettingsController, CronController, AiController, AiCallbackController, AiToolsController, IntegrationsController, WebhookCronController, HrDepartmentsController, HrEmployeesController, HrLeaveController, HrHolidaysController, HrCalendarController, HrController, NotificationsController, ImportsController, CommentsController, DocumentsController] })
class AppModule {}

export async function createApp(): Promise<INestApplication> {
  const app = await NestFactory.create(AppModule, { logger: ['error', 'warn'], bodyParser: true, rawBody: true });
  const http = app.getHttpAdapter().getInstance();
  http.disable('x-powered-by');
  http.set('trust proxy', 1);
  app.use((req: Request, res: Response, next: NextFunction) => {
    const id = /^[\w-]{8,64}$/.test(String(req.headers['x-request-id'] ?? '')) ? String(req.headers['x-request-id']) : randomUUID();
    req.headers['x-request-id'] = id;
    res.setHeader('X-Request-Id', id);
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    next();
  });
  app.setGlobalPrefix('api/v1');
  app.useGlobalFilters(new ProblemFilter());
  return app;
}
