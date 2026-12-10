// Generated from openapi/quotations.yaml by scripts/generate.mjs. Do not edit.
export interface paths {
    "/quotations": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** List quotations */
        get: operations["listQuotations"];
        put?: never;
        /** Create a draft quotation */
        post: operations["createQuotation"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/quotations/{quotationId}": {
        parameters: {
            query?: never;
            header?: never;
            path: {
                quotationId: string;
            };
            cookie?: never;
        };
        /** Get a quotation with lines, totals and history */
        get: operations["getQuotation"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        /**
         * Edit a draft or changes-requested quotation
         * @description Sending `lines` replaces all lines. Totals are recalculated.
         */
        patch: operations["updateQuotation"];
        trace?: never;
    };
    "/quotations/{quotationId}:submit": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** draft | changes_requested → pending_approval */
        post: operations["submitQuotation"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/quotations/{quotationId}:approve": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * pending_approval → approved
         * @description **PO decision D-W2-2:** may the creator approve their own quotation? Proposal: no
         *     (403 `QUOTATION_SELF_APPROVAL`).
         *     **PO decision D-W2-3:** approval thresholds by amount or discount (single approver
         *     proposed for v1).
         */
        post: operations["approveQuotation"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/quotations/{quotationId}:request-changes": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** pending_approval → changes_requested (reason required) */
        post: operations["requestQuotationChanges"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/quotations/{quotationId}:mark-sent": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Record that the approved quotation was sent
         * @description Allowed from `not_sent` through the end of `validUntil` in the tenant time zone.
         */
        post: operations["markQuotationSent"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/quotations/{quotationId}:record-response": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Record acceptance or rejection from the customer
         * @description Allowed from `sent`. Acceptance must be recorded through the end of `validUntil` in the tenant time zone.
         */
        post: operations["recordQuotationResponse"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/quotations/{quotationId}:expire": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Record that the quotation expired
         * @description Allowed from `not_sent` or `sent` after `validUntil` in the tenant time zone.
         */
        post: operations["expireQuotation"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/quotations/{quotationId}:record-contract": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Record an existing contract against an accepted quotation
         * @description The quotation owner may record one contract with its number and document link.
         */
        post: operations["recordQuotationContract"];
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
        /**
         * @description Prototype labels — draft Bản nháp, pending_approval Chờ duyệt, approved Đã duyệt, changes_requested Cần sửa.
         * @enum {string}
         */
        QuotationStatus: "draft" | "pending_approval" | "approved" | "changes_requested";
        QuotationLineInput: {
            /** @description Optional link to the product catalog (feature catalog-*); free-text lines allowed. */
            productId?: string | null;
            description: string;
            /**
             * @example gói
             * @example tháng
             * @example người dùng
             */
            unit?: string | null;
            quantity: number;
            unitPrice: components["schemas"]["Money"];
            /**
             * @description Same 0–100 rule the prototype validates today. Maximum allowed discount is **PO decision D-W2-4**.
             * @default 0
             */
            discountPercent: number;
        };
        QuotationLine: components["schemas"]["QuotationLineInput"] & {
            lineNo: number;
            readonly lineTotal: components["schemas"]["Money"];
        };
        /**
         * @description Server-calculated. Proposed formula: lineTotal = quantity × unitPrice × (1 − discount%);
         *     subtotal = Σ lineTotal; grandTotal = subtotal + taxTotal.
         *     **PO/Tech decision D-W2-5:** VAT rate(s), whether tax is per line or per document,
         *     and rounding (proposal: round half up to whole đồng per line).
         */
        QuotationTotals: {
            subtotal: components["schemas"]["Money"];
            discountTotal: components["schemas"]["Money"];
            taxTotal: components["schemas"]["Money"];
            grandTotal: components["schemas"]["Money"];
        };
        HistoryEntry: {
            /** Format: date-time */
            at: string;
            by: components["schemas"]["EmployeeRef"];
            /** @enum {string} */
            action: "create" | "update" | "submit" | "approve" | "request_changes";
            fromStatus?: components["schemas"]["QuotationStatus"] | null;
            toStatus: components["schemas"]["QuotationStatus"];
            note?: string | null;
        };
        Quotation: {
            opportunityId?: string;
            /** @example quo_01HZX7M2 */
            id: string;
            /**
             * @description Human-readable number. Format is **PO decision D-W2-6** (proposal BG-YYYY-NNNN).
             * @example BG-2026-0001
             */
            number: string;
            title: string;
            customer: {
                id: string;
                name: string;
            };
            status: components["schemas"]["QuotationStatus"];
            currency: string;
            /** Format: date */
            validUntil: string;
            paymentTerms?: string | null;
            owner: components["schemas"]["EmployeeRef"];
            lines: components["schemas"]["QuotationLine"][];
            totals: components["schemas"]["QuotationTotals"];
            /**
             * @description W3 delivery and response state. Present on approved quotations in W3.
             * @enum {string}
             */
            readonly deliveryStatus?: "not_sent" | "sent" | "accepted" | "rejected" | "expired";
            /**
             * @description Available actions for the current user. Omission means no actions.
             *     `create_order` requires an accepted quotation, an existing linked contract,
             *     permission to create an order and no previously created order.
             */
            readonly postApprovalActions?: ("mark_sent" | "record_response" | "expire" | "record_contract" | "create_order")[];
            readonly delivery?: components["schemas"]["MarkSentInput"] & components["schemas"]["RecordedAction"];
            readonly customerResponse?: components["schemas"]["CustomerResponseInput"] & components["schemas"]["RecordedAction"];
            /** @description Recorded contract, when present. */
            readonly contract?: components["schemas"]["RecordedContract"];
            /** @description Present once a draft sales order has been created from this quotation. */
            readonly salesOrderId?: string;
            history: components["schemas"]["HistoryEntry"][];
            /** @description Actions the current user may take now. Lets the UI show buttons without duplicating authorization logic. */
            readonly allowedActions: ("edit" | "submit" | "approve" | "request_changes")[];
            audit: components["schemas"]["AuditStamp"];
            readonly version: number;
        };
        QuotationSummary: {
            id: string;
            number: string;
            title: string;
            customer: {
                id: string;
                name: string;
            };
            status: components["schemas"]["QuotationStatus"];
            grandTotal: components["schemas"]["Money"];
            /** Format: date */
            validUntil: string;
            owner: components["schemas"]["EmployeeRef"];
        };
        QuotationPage: {
            items: components["schemas"]["QuotationSummary"][];
            page: components["schemas"]["PageInfo"];
        };
        QuotationInput: {
            opportunityId?: string;
            customerId: string;
            title: string;
            /** @default VND */
            currency: string;
            /**
             * Format: date
             * @description Must not be in the past (tenant time zone).
             */
            validUntil: string;
            paymentTerms?: string | null;
            /** @description Defaults to the current user. */
            ownerId?: string;
            lines: components["schemas"]["QuotationLineInput"][];
        };
        QuotationPatch: {
            title?: string;
            /** Format: date */
            validUntil?: string;
            paymentTerms?: string | null;
            ownerId?: string;
            lines?: components["schemas"]["QuotationLineInput"][];
        };
        TransitionNote: {
            note?: string;
        };
        MarkSentInput: {
            /** @description Channel used to send the quotation outside the ERP. */
            channel: string;
            note?: string;
        };
        CustomerResponseInput: {
            /** @enum {string} */
            decision: "accepted" | "rejected";
            note: string;
            /**
             * Format: uri
             * @description An HTTPS link is sufficient evidence. The API stores the URL as supplied.
             */
            evidenceUrl: string;
        };
        RecordedAction: {
            /** Format: date-time */
            at: string;
            by: components["schemas"]["EmployeeRef"];
        };
        RecordContractInput: {
            number: string;
            /**
             * Format: uri
             * @description Reference to the existing contract document. The API stores only the URL.
             */
            documentUrl: string;
        };
        RecordedContract: components["schemas"]["RecordContractInput"] & components["schemas"]["RecordedAction"] & {
            id: string;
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
        AuditStamp: {
            /** Format: date-time */
            createdAt: string;
            createdBy: components["schemas"]["EmployeeRef"];
            /** Format: date-time */
            updatedAt: string;
            updatedBy: components["schemas"]["EmployeeRef"];
        };
    };
    responses: {
        /** @description The user lacks the permission for this operation. */
        Forbidden: {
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
        /** @description Malformed request. */
        BadRequest: {
            headers: {
                [name: string]: unknown;
            };
            content: {
                "application/problem+json": components["schemas"]["Problem"];
            };
        };
        /** @description Missing or expired access token. */
        Unauthorized: {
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
    headers: {
        /** @description Version tag of the returned resource; send it back as `If-Match`. */
        ETag: string;
    };
    pathItems: never;
}
export type $defs = Record<string, never>;
export interface operations {
    listQuotations: {
        parameters: {
            query?: {
                /** @description Opaque cursor from `page.nextCursor` of the previous response. */
                cursor?: components["parameters"]["Cursor"];
                limit?: components["parameters"]["Limit"];
                /** @description Free-text search over the resource's display fields. */
                q?: components["parameters"]["Search"];
                status?: components["schemas"]["QuotationStatus"];
                customerId?: string;
            };
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description One page of quotation summaries. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["QuotationPage"];
                };
            };
            403: components["responses"]["Forbidden"];
        };
    };
    createQuotation: {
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
                "application/json": components["schemas"]["QuotationInput"];
            };
        };
        responses: {
            /** @description Created in `draft` with server-calculated totals. */
            201: {
                headers: {
                    ETag: components["headers"]["ETag"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Quotation"];
                };
            };
            403: components["responses"]["Forbidden"];
            /** @description Validation failed. */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
        };
    };
    getQuotation: {
        parameters: {
            query?: never;
            header?: never;
            path: {
                quotationId: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description The quotation. */
            200: {
                headers: {
                    ETag: components["headers"]["ETag"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Quotation"];
                };
            };
            404: components["responses"]["NotFound"];
        };
    };
    updateQuotation: {
        parameters: {
            query?: never;
            header: {
                /** @description ETag from the last read of the resource. A mismatch returns 412. */
                "If-Match": components["parameters"]["IfMatch"];
            };
            path: {
                quotationId: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["QuotationPatch"];
            };
        };
        responses: {
            /** @description Updated. */
            200: {
                headers: {
                    ETag: components["headers"]["ETag"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Quotation"];
                };
            };
            403: components["responses"]["Forbidden"];
            /** @description Not editable in the current status. */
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
    submitQuotation: {
        parameters: {
            query?: never;
            header: {
                /** @description ETag from the last read of the resource. A mismatch returns 412. */
                "If-Match": components["parameters"]["IfMatch"];
            };
            path: {
                quotationId: string;
            };
            cookie?: never;
        };
        requestBody?: {
            content: {
                "application/json": components["schemas"]["TransitionNote"];
            };
        };
        responses: {
            /** @description Submitted for approval. */
            200: {
                headers: {
                    ETag: components["headers"]["ETag"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Quotation"];
                };
            };
            409: components["responses"]["Conflict"];
            412: components["responses"]["PreconditionFailed"];
            /** @description The quotation is incomplete (e.g. no lines, validity date in the past). */
            422: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
        };
    };
    approveQuotation: {
        parameters: {
            query?: never;
            header: {
                /** @description ETag from the last read of the resource. A mismatch returns 412. */
                "If-Match": components["parameters"]["IfMatch"];
            };
            path: {
                quotationId: string;
            };
            cookie?: never;
        };
        requestBody?: {
            content: {
                "application/json": components["schemas"]["TransitionNote"];
            };
        };
        responses: {
            /** @description Approved. The quotation is now read-only. */
            200: {
                headers: {
                    ETag: components["headers"]["ETag"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Quotation"];
                };
            };
            403: components["responses"]["Forbidden"];
            /** @description Not pending approval. */
            409: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            412: components["responses"]["PreconditionFailed"];
        };
    };
    requestQuotationChanges: {
        parameters: {
            query?: never;
            header: {
                /** @description ETag from the last read of the resource. A mismatch returns 412. */
                "If-Match": components["parameters"]["IfMatch"];
            };
            path: {
                quotationId: string;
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
            /** @description Returned to the owner for changes. */
            200: {
                headers: {
                    ETag: components["headers"]["ETag"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Quotation"];
                };
            };
            403: components["responses"]["Forbidden"];
            409: components["responses"]["Conflict"];
            422: components["responses"]["ValidationFailed"];
        };
    };
    markQuotationSent: {
        parameters: {
            query?: never;
            header: {
                /** @description ETag from the last read of the resource. A mismatch returns 412. */
                "If-Match": components["parameters"]["IfMatch"];
            };
            path: {
                quotationId: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                /**
                 * @example {
                 *       "channel": "email"
                 *     }
                 */
                "application/json": components["schemas"]["MarkSentInput"];
            };
        };
        responses: {
            /** @description Updated quotation with its new strong ETag. */
            200: {
                headers: {
                    ETag: components["headers"]["ETag"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Quotation"];
                };
            };
            400: components["responses"]["BadRequest"];
            401: components["responses"]["Unauthorized"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            /** @description The transition is unavailable (`QUOTATION_INVALID_TRANSITION`). */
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
    recordQuotationResponse: {
        parameters: {
            query?: never;
            header: {
                /** @description ETag from the last read of the resource. A mismatch returns 412. */
                "If-Match": components["parameters"]["IfMatch"];
            };
            path: {
                quotationId: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                /**
                 * @example {
                 *       "decision": "accepted",
                 *       "note": "Customer accepted the quoted terms.",
                 *       "evidenceUrl": "https://example.com/customer-replies/123"
                 *     }
                 */
                "application/json": components["schemas"]["CustomerResponseInput"];
            };
        };
        responses: {
            /** @description Updated quotation with its new strong ETag. */
            200: {
                headers: {
                    ETag: components["headers"]["ETag"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Quotation"];
                };
            };
            400: components["responses"]["BadRequest"];
            401: components["responses"]["Unauthorized"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            /** @description The transition is unavailable (`QUOTATION_INVALID_TRANSITION`). */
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
    expireQuotation: {
        parameters: {
            query?: never;
            header: {
                /** @description ETag from the last read of the resource. A mismatch returns 412. */
                "If-Match": components["parameters"]["IfMatch"];
            };
            path: {
                quotationId: string;
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Updated quotation with its new strong ETag. */
            200: {
                headers: {
                    ETag: components["headers"]["ETag"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Quotation"];
                };
            };
            400: components["responses"]["BadRequest"];
            401: components["responses"]["Unauthorized"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            /** @description The transition is unavailable (`QUOTATION_INVALID_TRANSITION`). */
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
    recordQuotationContract: {
        parameters: {
            query?: never;
            header: {
                /** @description ETag from the last read of the resource. A mismatch returns 412. */
                "If-Match": components["parameters"]["IfMatch"];
            };
            path: {
                quotationId: string;
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                /**
                 * @example {
                 *       "number": "HD-2026-0001",
                 *       "documentUrl": "https://example.com/contracts/HD-2026-0001"
                 *     }
                 */
                "application/json": components["schemas"]["RecordContractInput"];
            };
        };
        responses: {
            /** @description Updated quotation with its linked contract and new strong ETag. */
            200: {
                headers: {
                    ETag: components["headers"]["ETag"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["Quotation"];
                };
            };
            400: components["responses"]["BadRequest"];
            401: components["responses"]["Unauthorized"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            /** @description The quotation is not accepted or already has a contract. */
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
}
