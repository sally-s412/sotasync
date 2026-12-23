// Generated from openapi/invoices.yaml by scripts/generate.mjs. Do not edit.
export interface paths {
    "/invoices": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** List invoices (receivables) */
        get: operations["listInvoices"];
        put?: never;
        /** Raise an invoice against a sales order */
        post: operations["createInvoice"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/invoices/{invoiceId}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Get an invoice with its payments */
        get: operations["getInvoice"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/invoices/{invoiceId}:cancel": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Cancel an invoice with no net payments */
        post: operations["cancelInvoice"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/invoices/{invoiceId}/payments": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Record a confirmed payment against an invoice */
        post: operations["recordPayment"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/payments/{paymentId}:reverse": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Reverse a payment with a negative entry (the original is kept) */
        post: operations["reversePayment"];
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
        InvoiceInput: {
            salesOrderId: string;
            description: string;
            amount: components["schemas"]["Money"];
            /**
             * Format: date
             * @description Defaults to today (workspace time zone); not in the future.
             */
            issueDate?: string;
            /**
             * Format: date
             * @description On or after issueDate.
             */
            dueDate: string;
        };
        ReasonInput: {
            reason: string;
        };
        PaymentInput: {
            amount: components["schemas"]["Money"];
            /** Format: date */
            receivedOn: string;
            /** @enum {string} */
            method: "bank_transfer" | "cash";
            reference?: string | null;
            note?: string | null;
        };
        Payment: {
            id: string;
            number: string;
            invoiceId: string;
            amount: components["schemas"]["Money"];
            /** Format: date */
            receivedOn: string;
            /** @enum {string} */
            method: "bank_transfer" | "cash";
            reference?: string | null;
            note?: string | null;
            reversalOf: string | null;
            reversedBy: string | null;
            /** Format: date-time */
            recordedAt: string;
            recordedBy: components["schemas"]["EmployeeRef"];
        };
        Invoice: {
            id: string;
            number: string;
            salesOrder: {
                id: string;
                number: string;
            };
            customer: {
                id: string;
                name: string;
            };
            description: string;
            amount: components["schemas"]["Money"];
            /** Format: date */
            issueDate: string;
            /** Format: date */
            dueDate: string;
            /** @enum {string} */
            status: "open" | "due_soon" | "partial" | "overdue" | "paid" | "cancelled";
            paid: components["schemas"]["Money"];
            remaining: components["schemas"]["Money"];
            cancellation: {
                /** Format: date-time */
                at?: string;
                by?: components["schemas"]["EmployeeRef"];
                reason?: string;
            } | null;
            /** @description Present on single-invoice responses, oldest first. */
            payments?: components["schemas"]["Payment"][];
            allowedActions: ("record_payment" | "cancel")[];
            audit: components["schemas"]["AuditStamp"];
            version: number;
        };
        PaymentResult: {
            payment: components["schemas"]["Payment"];
            invoice: components["schemas"]["Invoice"];
        };
        Money: {
            /** @description Amount in the currency's minor unit. VND has none, so this is whole đồng. */
            amount: number;
            /** @example VND */
            currency: string;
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
        /** @description Missing or expired access token. */
        Unauthorized: {
            headers: {
                [name: string]: unknown;
            };
            content: {
                "application/problem+json": components["schemas"]["Problem"];
            };
        };
        /** @description The user lacks the permission for this operation. */
        Forbidden: {
            headers: {
                [name: string]: unknown;
            };
            content: {
                "application/problem+json": components["schemas"]["Problem"];
            };
        };
        /** @description Business validation failed; see `errors`. */
        ValidationFailed: {
            headers: {
                [name: string]: unknown;
            };
            content: {
                "application/problem+json": components["schemas"]["Problem"];
            };
        };
        /** @description Resource does not exist in this tenant. */
        NotFound: {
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
        InvoiceId: string;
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
    headers: {
        /** @description Version tag of the returned resource; send it back as `If-Match`. */
        ETag: string;
    };
    pathItems: never;
}
export type $defs = Record<string, never>;
export interface operations {
    listInvoices: {
        parameters: {
            query?: {
                /** @description Opaque cursor from `page.nextCursor` of the previous response. */
                cursor?: components["parameters"]["Cursor"];
                limit?: components["parameters"]["Limit"];
                /** @description Free-text search over the resource's display fields. */
                q?: components["parameters"]["Search"];
                /** @description `outstanding` = not cancelled and something remaining (includes overdue). */
                status?: "outstanding" | "overdue" | "paid" | "cancelled";
                customerId?: string;
                salesOrderId?: string;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description One page of invoices, without their payments. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": {
                        items: components["schemas"]["Invoice"][];
                        page: components["schemas"]["PageInfo"];
                    };
                };
            };
            401: components["responses"]["Unauthorized"];
            403: components["responses"]["Forbidden"];
            422: components["responses"]["ValidationFailed"];
        };
    };
    createInvoice: {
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
                "application/json": components["schemas"]["InvoiceInput"];
            };
        };
        responses: {
            /** @description Created. */
            201: {
                headers: {
                    ETag: components["headers"]["ETag"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Invoice"];
                };
            };
            401: components["responses"]["Unauthorized"];
            403: components["responses"]["Forbidden"];
            /** @description Would exceed the order's grand total (`INVOICE_EXCEEDS_ORDER`). */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            422: components["responses"]["ValidationFailed"];
        };
    };
    getInvoice: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                invoiceId: components["parameters"]["InvoiceId"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The invoice. */
            200: {
                headers: {
                    ETag: components["headers"]["ETag"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Invoice"];
                };
            };
            401: components["responses"]["Unauthorized"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
        };
    };
    cancelInvoice: {
        parameters: {
            query?: never;
            header: {
                /** @description ETag from the last read of the resource. A mismatch returns 412. */
                "If-Match": components["parameters"]["IfMatch"];
            };
            path: {
                invoiceId: components["parameters"]["InvoiceId"];
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["ReasonInput"];
            };
        };
        responses: {
            /** @description Cancelled. */
            200: {
                headers: {
                    ETag: components["headers"]["ETag"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Invoice"];
                };
            };
            401: components["responses"]["Unauthorized"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            /** @description Already cancelled (`INVOICE_ALREADY_CANCELLED`) or has net payments (`INVOICE_HAS_PAYMENTS`). */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            412: components["responses"]["PreconditionFailed"];
            422: components["responses"]["ValidationFailed"];
        };
    };
    recordPayment: {
        parameters: {
            query?: never;
            header: {
                /** @description Client-generated UUID. Repeating a request with the same key returns the original result instead of creating a duplicate. */
                "Idempotency-Key": components["parameters"]["IdempotencyKey"];
            };
            path: {
                invoiceId: components["parameters"]["InvoiceId"];
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["PaymentInput"];
            };
        };
        responses: {
            /** @description Recorded. */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PaymentResult"];
                };
            };
            401: components["responses"]["Unauthorized"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            /** @description The invoice is cancelled (`INVOICE_CANCELLED`). */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            422: components["responses"]["ValidationFailed"];
        };
    };
    reversePayment: {
        parameters: {
            query?: never;
            header: {
                /** @description Client-generated UUID. Repeating a request with the same key returns the original result instead of creating a duplicate. */
                "Idempotency-Key": components["parameters"]["IdempotencyKey"];
            };
            path: {
                paymentId: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["ReasonInput"];
            };
        };
        responses: {
            /** @description Reversal recorded. */
            201: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["PaymentResult"];
                };
            };
            401: components["responses"]["Unauthorized"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            /** @description Already reversed (`PAYMENT_ALREADY_REVERSED`) or is itself a reversal (`PAYMENT_IS_REVERSAL`). */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            422: components["responses"]["ValidationFailed"];
        };
    };
}
