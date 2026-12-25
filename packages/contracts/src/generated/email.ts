// Generated from openapi/email.yaml by scripts/generate.mjs. Do not edit.
export interface paths {
    "/emails": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["listEmails"];
        put?: never;
        post: operations["sendEmail"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/emails/{emailId}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["getEmail"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/emails/{emailId}:retry": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** @description Only `failed` messages (409 EMAIL_NOT_FAILED); refused while the address is suppressed (409 EMAIL_SUPPRESSED). */
        post: operations["retryEmail"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/email/settings": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** @description Whether a provider is configured, the sender and any Staging restriction. Never returns keys. */
        get: operations["getEmailSettings"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/email/suppressions": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get: operations["listSuppressions"];
        put?: never;
        /** @description Queued mail to the address becomes `suppressed`. 422 EMAIL_ALREADY_SUPPRESSED when already active. */
        post: operations["addSuppression"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/email/suppressions/{suppressionId}:lift": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        post: operations["liftSuppression"];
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
        /** @enum {string} */
        EmailStatus: "queued" | "sending" | "sent" | "failed" | "suppressed" | "blocked";
        Email: {
            id: string;
            to: {
                address?: string;
                name?: string | null;
            };
            subject: string;
            body: string;
            entity: Record<string, never> | null;
            status: components["schemas"]["EmailStatus"];
            attempts: number;
            /** Format: date-time */
            nextAttemptAt: string | null;
            lastError: string | null;
            provider: string | null;
            providerMessageId: string | null;
            /** Format: date-time */
            sentAt: string | null;
            /** @description The PDF attached to this email, if any (file name and size in bytes). */
            attachment?: {
                name?: string;
                size?: number;
            } | null;
            /** Format: date-time */
            createdAt: string;
            createdBy: components["schemas"]["EmployeeRef"];
            version: number;
        };
        Suppression: {
            id: string;
            address: string;
            /** @enum {string} */
            reason: "bounce" | "complaint" | "unsubscribe" | "manual";
            note: string | null;
            active: boolean;
            /** Format: date-time */
            createdAt: string;
            /** Format: date-time */
            liftedAt: string | null;
            liftReason: string | null;
        };
        /** @description Reference to an employee of the tenant (demo data uses EMP-001…EMP-007). */
        EmployeeRef: {
            /** @example EMP-002 */
            id: string;
            /** @example Bùi Quang Lợi */
            displayName: string;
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
    };
    parameters: {
        /** @description Opaque cursor from `page.nextCursor` of the previous response. */
        Cursor: string;
        Limit: number;
        /** @description Client-generated UUID. Repeating a request with the same key returns the original result instead of creating a duplicate. */
        IdempotencyKey: string;
    };
    requestBodies: never;
    headers: never;
    pathItems: never;
}
export type $defs = Record<string, never>;
export interface operations {
    listEmails: {
        parameters: {
            query?: {
                /** @description Opaque cursor from `page.nextCursor` of the previous response. */
                cursor?: components["parameters"]["Cursor"];
                limit?: components["parameters"]["Limit"];
                status?: components["schemas"]["EmailStatus"];
                entityType?: "customer" | "ticket" | "quotation" | "invoice";
                entityId?: string;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description One page of messages. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        items: components["schemas"]["Email"][];
                        page: components["schemas"]["PageInfo"];
                    };
                };
            };
        };
    };
    sendEmail: {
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
                    /** Format: email */
                    to: string;
                    toName?: string | null;
                    /** @description No line breaks. */
                    subject: string;
                    /** @description Plain text. */
                    body: string;
                    /** @description Related record; must exist in this workspace and be readable by the sender. */
                    entity?: {
                        /** @enum {string} */
                        type?: "customer" | "ticket" | "quotation" | "invoice";
                        id?: string;
                    } | null;
                    /** @description Attach the related quotation (or the invoice's payment request) as a PDF, snapshotted when the email is queued. Only with entity type quotation or invoice. */
                    attachPdf?: boolean;
                };
            };
        };
        responses: {
            /** @description Written to the outbox; status after the first attempt. */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Email"];
                };
            };
            422: components["responses"]["ValidationFailed"];
        };
    };
    getEmail: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                emailId: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The message. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Email"];
                };
            };
        };
    };
    retryEmail: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                emailId: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Requeued and attempted. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Email"];
                };
            };
            409: components["responses"]["Conflict"];
        };
    };
    getEmailSettings: {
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
                    "application/json": {
                        configured: boolean;
                        provider: string | null;
                        from: string | null;
                        restrictedToDomains: string[];
                    };
                };
            };
        };
    };
    listSuppressions: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Entries (active and lifted). */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        items?: components["schemas"]["Suppression"][];
                    };
                };
            };
        };
    };
    addSuppression: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    /** Format: email */
                    address: string;
                    /** @enum {string} */
                    reason: "bounce" | "complaint" | "unsubscribe" | "manual";
                    note?: string | null;
                };
            };
        };
        responses: {
            /** @description Added. */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Suppression"];
                };
            };
        };
    };
    liftSuppression: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                suppressionId: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    reason: string;
                };
            };
        };
        responses: {
            /** @description Lifted; the entry stays as history. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Suppression"];
                };
            };
        };
    };
}
