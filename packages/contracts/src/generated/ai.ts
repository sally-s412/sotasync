// Generated from openapi/ai.yaml by scripts/generate.mjs. Do not edit.
export interface paths {
    "/ai/settings": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["getAiSettings"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch: operations["updateAiSettings"];
        trace?: never;
    };
    "/ai/runs": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** @description The caller's own runs; members with audit:read see all. */
        get: operations["listAiRuns"];
        put?: never;
        /** @description The caller must also be allowed to read the subject. 409 AI_DISABLED / AI_QUOTA_EXCEEDED; 503 AI_NOT_CONFIGURED. */
        post: operations["startAiRun"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/ai/runs/{runId}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["getAiRun"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/ai/runs/{runId}:cancel": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post: operations["cancelAiRun"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/ai/callbacks/runs": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * @description Called by the AI service. `X-SotaSync-Signature: t=<unix>,v1=<hex HMAC-SHA256 of "<t>.<raw body>">` with
         *     AI_CALLBACK_SECRET; ±5 minutes. Idempotent by (runId, seq); events older than the last applied seq and
         *     events after a terminal state are recorded but not applied. Output ≤ 64 KiB.
         */
        post: operations["aiRunCallback"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/ai/tools/{tool}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * @description Called by the AI service with `Authorization: Bearer AI_TOOLS_TOKEN` and `X-Delegation` (the token it received
         *     for the run; 15 minutes). Membership, role permissions, the kill switch and the run's state are checked live on
         *     every call, and every call is recorded (arguments redacted). Tools: crm.get_account_overview, crm.search,
         *     crm.list_activities, erp.get_quote, finance.get_receivables (read, minimised, no contact details);
         *     mail.create_draft (inert); mail.request_send (creates a pending human approval; needs email:send).
         */
        post: operations["callAiTool"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/ai/approvals": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["listAiApprovals"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/ai/approvals/{approvalId}:approve": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** @description Assignee only. Optional edited subject/body. The email goes through the outbox (POST /emails rules). */
        post: operations["approveAiAction"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/ai/approvals/{approvalId}:reject": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post: operations["rejectAiAction"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
}
export type webhooks = Record<string, never>;
export interface components {
    schemas: {
        AiSettings: {
            connected?: boolean;
            enabled?: boolean;
            dailyRunLimit?: number;
            capabilities?: string[];
            version?: number;
        };
        AiRun: {
            id?: string;
            capability?: string;
            subject?: Record<string, never>;
            /** @enum {string} */
            status?: "requested" | "queued" | "running" | "succeeded" | "failed" | "cancelled";
            output?: Record<string, never> | null;
            usage?: Record<string, never> | null;
            error?: string | null;
            requestedBy?: components["schemas"]["EmployeeRef"];
            /** Format: date-time */
            createdAt?: string;
            /** Format: date-time */
            completedAt?: string | null;
        };
        /** @description Reference to an employee of the tenant (demo data uses EMP-001…EMP-007). */
        EmployeeRef: {
            /** @example EMP-002 */
            id: string;
            /** @example Bùi Quang Lợi */
            displayName: string;
        };
    };
    responses: never;
    parameters: {
        /** @description ETag from the last read of the resource. A mismatch returns 412. */
        IfMatch: string;
        /** @description Client-generated UUID. Repeating a request with the same key returns the original result instead of creating a duplicate. */
        IdempotencyKey: string;
    };
    requestBodies: never;
    headers: never;
    pathItems: never;
}
export type $defs = Record<string, never>;
export interface operations {
    getAiSettings: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Settings. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AiSettings"];
                };
            };
        };
    };
    updateAiSettings: {
        parameters: {
            query?: never;
            header: {
                /** @description ETag from the last read of the resource. A mismatch returns 412. */
                "If-Match": components["parameters"]["IfMatch"];
            };
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    enabled?: boolean;
                    dailyRunLimit?: number;
                };
            };
        };
        responses: {
            /** @description Saved. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AiSettings"];
                };
            };
        };
    };
    listAiRuns: {
        parameters: {
            query?: {
                subjectType?: string;
                subjectId?: string;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Runs. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        items?: components["schemas"]["AiRun"][];
                    };
                };
            };
        };
    };
    startAiRun: {
        parameters: {
            query?: never;
            header: {
                /** @description Client-generated UUID. Repeating a request with the same key returns the original result instead of creating a duplicate. */
                "Idempotency-Key": components["parameters"]["IdempotencyKey"];
            };
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /** @enum {string} */
                    capability: "summary" | "draft_email" | "suggest_followups";
                    subject: {
                        /** @enum {string} */
                        type?: "customer" | "opportunity" | "ticket" | "quotation";
                        id?: string;
                    };
                    instructions?: string | null;
                };
            };
        };
        responses: {
            /** @description Recorded and handed to the AI service (status queued) or failed to start. */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["AiRun"];
                };
            };
        };
    };
    getAiRun: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                runId: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Run with its tool calls. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    cancelAiRun: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                runId: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Cancelled. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    aiRunCallback: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    runId: string;
                    externalRunId: string;
                    seq: number;
                    /** @enum {string} */
                    status: "queued" | "running" | "succeeded" | "failed" | "cancelled";
                    /** @description { text?, draft?: {subject, body}, suggestions?: string[] } */
                    output?: Record<string, never>;
                    /** @description Reported by the AI service, e.g. { model, inputTokens, outputTokens, latencyMs } */
                    usage?: Record<string, never>;
                    error?: string | null;
                };
            };
        };
        responses: {
            /** @description { result: applied | duplicate | stale } */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Bad signature. */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    callAiTool: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                tool: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    args?: Record<string, never>;
                };
            };
        };
        responses: {
            /** @description { tool, result } */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Bad token or delegation. */
            401: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description Not permitted for the delegated user. */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
            /** @description AI_RUN_CLOSED / AI_DISABLED. */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    listAiApprovals: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Approvals assigned to the caller. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    approveAiAction: {
        parameters: {
            query?: never;
            header: {
                /** @description ETag from the last read of the resource. A mismatch returns 412. */
                "If-Match": components["parameters"]["IfMatch"];
            };
            path: {
                approvalId: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Approved. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
    rejectAiAction: {
        parameters: {
            query?: never;
            header: {
                /** @description ETag from the last read of the resource. A mismatch returns 412. */
                "If-Match": components["parameters"]["IfMatch"];
            };
            path: {
                approvalId: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Rejected (reason required). */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content?: never;
            };
        };
    };
}
