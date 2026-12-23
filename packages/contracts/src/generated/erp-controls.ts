// Generated from openapi/erp-controls.yaml by scripts/generate.mjs. Do not edit.
export interface paths {
    "/quotations/{quotationId}:verify-response": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /** Verify or reject the customer's acceptance evidence (second person) */
        post: operations["verifyQuotationResponse"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/workspace-settings": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Workspace controls for the selected workspace */
        get: operations["getWorkspaceSettings"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        /** Change workspace controls (audited) */
        patch: operations["updateWorkspaceSettings"];
        trace?: never;
    };
}
export type webhooks = Record<string, never>;
export interface components {
    schemas: {
        VerifyResponseInput: {
            /** @enum {string} */
            decision: "verified" | "rejected";
            /** @description Required (3+ characters) when rejecting. */
            note?: string | null;
        };
        AcceptanceVerification: {
            /** @enum {string} */
            status: "awaiting" | "verified" | "rejected";
            /** Format: date-time */
            at?: string;
            by?: components["schemas"]["EmployeeRef"];
            note?: string | null;
        };
        WorkspaceSettings: {
            /** @default false */
            allowSelfApproval: boolean;
            /** @default true */
            acceptanceVerification: boolean;
        };
        /**
         * @description Prototype labels — draft Bản nháp, pending_approval Chờ duyệt, approved Đã duyệt, changes_requested Cần sửa.
         * @enum {string}
         */
        QuotationStatus: "draft" | "pending_approval" | "approved" | "changes_requested";
        /** @description Reference to an employee of the tenant (demo data uses EMP-001…EMP-007). */
        EmployeeRef: {
            /** @example EMP-002 */
            id: string;
            /** @example Bùi Quang Lợi */
            displayName: string;
        };
        Money: {
            /** @description Amount in the currency's minor unit. VND has none, so this is whole đồng. */
            amount: number;
            /** @example VND */
            currency: string;
        };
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
        MarkSentInput: {
            /** @description Channel used to send the quotation outside the ERP. */
            channel: string;
            note?: string;
        };
        RecordedAction: {
            /** Format: date-time */
            at: string;
            by: components["schemas"]["EmployeeRef"];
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
        AuditStamp: {
            /** Format: date-time */
            createdAt: string;
            createdBy: components["schemas"]["EmployeeRef"];
            /** Format: date-time */
            updatedAt: string;
            updatedBy: components["schemas"]["EmployeeRef"];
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
        /** @description The user lacks the permission for this operation. */
        Forbidden: {
            headers: {
                [name: string]: unknown;
            };
            content: {
                "application/problem+json": components["schemas"]["Problem"];
            };
        };
    };
    parameters: {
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
    verifyQuotationResponse: {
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
                "application/json": components["schemas"]["VerifyResponseInput"];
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
            401: components["responses"]["Unauthorized"];
            /** @description No permission, or the caller recorded the response or owns the quotation (`VERIFIER_NOT_INDEPENDENT`). */
            403: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/problem+json": components["schemas"]["Problem"];
                };
            };
            404: components["responses"]["NotFound"];
            /** @description No acceptance is awaiting verification (`QUOTATION_INVALID_TRANSITION`). */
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
    getWorkspaceSettings: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Current controls. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["WorkspaceSettings"];
                };
            };
            401: components["responses"]["Unauthorized"];
            403: components["responses"]["Forbidden"];
        };
    };
    updateWorkspaceSettings: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["WorkspaceSettings"];
            };
        };
        responses: {
            /** @description Updated controls. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["WorkspaceSettings"];
                };
            };
            401: components["responses"]["Unauthorized"];
            403: components["responses"]["Forbidden"];
            422: components["responses"]["ValidationFailed"];
        };
    };
}
