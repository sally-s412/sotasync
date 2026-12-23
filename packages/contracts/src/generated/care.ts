// Generated from openapi/care.yaml by scripts/generate.mjs. Do not edit.
export interface paths {
    "/tickets": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["listTickets"];
        put?: never;
        post: operations["createTicket"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/tickets/{ticketId}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["getTicket"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/tickets/{ticketId}:{verb}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * @description `reply` {body} public reply; `note` {body} internal; `transition` {status, resolution when resolved};
         *     `assign` {assigneeId|null}; `reprioritize` {priority}. 409 codes: TICKET_CLOSED, TICKET_NOT_ACTIVE,
         *     TICKET_TRANSITION_INVALID, TICKET_REOPEN_WINDOW_PASSED.
         */
        post: operations["ticketAction"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/care/sla-policy": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["getSlaPolicy"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch: operations["updateSlaPolicy"];
        trace?: never;
    };
}
export type webhooks = Record<string, never>;
export interface components {
    schemas: {
        /** @enum {string} */
        Priority: "P1" | "P2" | "P3" | "P4";
        /** @enum {string} */
        TicketStatus: "open" | "in_progress" | "waiting_customer" | "resolved" | "closed";
        Target: {
            firstResponseMin: number;
            resolutionMin: number;
        };
        SlaTargets: {
            P1: components["schemas"]["Target"];
            P2: components["schemas"]["Target"];
            P3: components["schemas"]["Target"];
            P4: components["schemas"]["Target"];
        };
        SlaPolicy: {
            targets: components["schemas"]["SlaTargets"];
            reopenWindowDays: number;
            version: number;
            isDefault: boolean;
        };
        Ticket: {
            id: string;
            /** @example TK-2026-0001 */
            number: string;
            customer: {
                id: string;
                name: string;
            };
            subject: string;
            description: string;
            channel: string;
            priority: components["schemas"]["Priority"];
            status: components["schemas"]["TicketStatus"];
            assignee: components["schemas"]["EmployeeRef"] | null;
            resolution: string | null;
            /** Format: date-time */
            resolvedAt: string | null;
            reopenCount: number;
            sla: {
                /** Format: date-time */
                firstResponseDue: string;
                /** Format: date-time */
                firstRespondedAt: string | null;
                firstResponseBreached: boolean;
                /** Format: date-time */
                resolutionDue: string;
                resolutionBreached: boolean;
                paused: boolean;
                minutesLeft: number | null;
            };
            allowedActions: components["schemas"]["TicketStatus"][];
            audit: components["schemas"]["AuditStamp"];
            version: number;
        };
        TicketEvent: {
            id: string;
            /** @enum {string} */
            kind: "created" | "reply" | "note" | "status" | "assign" | "priority";
            public: boolean;
            body: string | null;
            data: Record<string, never> | null;
            /** Format: date-time */
            at: string;
            by: components["schemas"]["EmployeeRef"];
        };
        /** @description Reference to an employee of the tenant (demo data uses EMP-001…EMP-007). */
        EmployeeRef: {
            /** @example EMP-002 */
            id: string;
            /** @example Bùi Quang Lợi */
            displayName: string;
        };
        AuditStamp: {
            /** Format: date-time */
            createdAt: string;
            createdBy: components["schemas"]["EmployeeRef"];
            /** Format: date-time */
            updatedAt: string;
            updatedBy: components["schemas"]["EmployeeRef"];
        };
        PageInfo: {
            nextCursor?: string | null;
            hasMore: boolean;
        };
        /** @description RFC 9457 problem details with KimKim business fields. */
        Problem: {
            /** Format: uri-reference */
            type: string;
            title: string;
            status: number;
            detail?: string;
            instance?: string;
            /**
             * @description Stable business error code the frontend maps to a message.
             * @example VALIDATION_FAILED
             * @example QUOTATION_INVALID_TRANSITION
             */
            code: string;
            /** @description Field-level validation errors (422 only). */
            errors?: {
                /** @description JSON pointer-like path, e.g. `lines[0].quantity`. */
                field: string;
                code: string;
                message: string;
            }[];
        };
    };
    responses: {
        /** @description Business validation failed; see `errors`. */
        ValidationFailed: {
            headers: {
                [name: string]: unknown;
            };
            content: {
                "application/problem+json": components["schemas"]["Problem"];
            };
        };
        /** @description The requested state transition is not allowed from the current state. */
        Conflict: {
            headers: {
                [name: string]: unknown;
            };
            content: {
                "application/problem+json": components["schemas"]["Problem"];
            };
        };
        /** @description `If-Match` does not match the current version (someone else changed it). */
        PreconditionFailed: {
            headers: {
                [name: string]: unknown;
            };
            content: {
                "application/problem+json": components["schemas"]["Problem"];
            };
        };
    };
    parameters: {
        /** @description Opaque cursor from `page.nextCursor` of the previous response. */
        Cursor: string;
        Limit: number;
        /** @description Free-text search over the resource's display fields. */
        Search: string;
        /** @description Client-generated UUID. Repeating a request with the same key returns the original result instead of creating a duplicate. */
        IdempotencyKey: string;
        /** @description ETag from the last read of the resource. A mismatch returns 412. */
        IfMatch: string;
    };
    requestBodies: never;
    headers: never;
    pathItems: never;
}
export type $defs = Record<string, never>;
export interface operations {
    listTickets: {
        parameters: {
            query?: {
                /** @description Opaque cursor from `page.nextCursor` of the previous response. */
                cursor?: components["parameters"]["Cursor"];
                limit?: components["parameters"]["Limit"];
                /** @description Free-text search over the resource's display fields. */
                q?: components["parameters"]["Search"];
                view?: "active" | "breached" | "mine" | "open" | "in_progress" | "waiting_customer" | "resolved" | "closed";
                priority?: components["schemas"]["Priority"];
                customerId?: string;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description One page of tickets. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        items: components["schemas"]["Ticket"][];
                        page: components["schemas"]["PageInfo"];
                    };
                };
            };
        };
    };
    createTicket: {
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
                    customerId: string;
                    subject: string;
                    description: string;
                    /** @enum {string} */
                    channel: "email" | "phone" | "chat" | "portal" | "other";
                    priority?: components["schemas"]["Priority"];
                    assigneeId?: string | null;
                };
            };
        };
        responses: {
            /** @description Created. */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Ticket"];
                };
            };
            422: components["responses"]["ValidationFailed"];
        };
    };
    getTicket: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                ticketId: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Ticket with its event log. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Ticket"] & {
                        events: components["schemas"]["TicketEvent"][];
                    };
                };
            };
        };
    };
    ticketAction: {
        parameters: {
            query?: never;
            header: {
                /** @description ETag from the last read of the resource. A mismatch returns 412. */
                "If-Match": components["parameters"]["IfMatch"];
            };
            path: {
                ticketId: string;
                verb: "reply" | "note" | "transition" | "assign" | "reprioritize";
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": Record<string, never>;
            };
        };
        responses: {
            /** @description Updated. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Ticket"];
                };
            };
            409: components["responses"]["Conflict"];
            412: components["responses"]["PreconditionFailed"];
        };
    };
    getSlaPolicy: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Policy (defaults when never saved). */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["SlaPolicy"];
                };
            };
        };
    };
    updateSlaPolicy: {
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
                    targets: components["schemas"]["SlaTargets"];
                    reopenWindowDays?: number;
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
                    "application/json": components["schemas"]["SlaPolicy"];
                };
            };
            412: components["responses"]["PreconditionFailed"];
        };
    };
}
